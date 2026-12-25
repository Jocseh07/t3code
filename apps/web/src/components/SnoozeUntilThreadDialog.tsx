import { useAtomValue } from "@effect/atom-react";
import {
  changedSnoozeWait,
  snoozeWaitCandidates,
} from "@t3tools/client-runtime/state/thread-snooze-wait";
import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import {
  MAX_SNOOZE_WAIT_MESSAGE_CHARS,
  MAX_SNOOZE_WAIT_THREADS,
  type OrchestrationV2SnoozeWaitCondition,
} from "@t3tools/contracts/orchestrationV2";
import { INDEFINITE_SNOOZE_UNTIL } from "@t3tools/contracts/settings";
import { T, useGT } from "gt-react";
import { useId, useState } from "react";

import { environmentThreadShells } from "../state/threads";
import { textDirection } from "../textDirection";
import { finishCustomSnooze } from "./customSnoozeDialogStore";
import { Button } from "./ui/button";
import { Checkbox } from "./ui/checkbox";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "./ui/dialog";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Textarea } from "./ui/textarea";
import { Toggle, ToggleGroup } from "./ui/toggle-group";

export function SnoozeUntilThreadDialog(props: { snoozing: ReadonlyArray<ScopedThreadRef> }) {
  const gt = useGT();
  const threads = useAtomValue(environmentThreadShells.visibleThreadShellsAtom);
  const environmentId = props.snoozing[0]!.environmentId;
  const snoozing = new Set(props.snoozing.map((ref) => ref.threadId));
  const allThreads = useAtomValue(environmentThreadShells.threadShellsAtom);
  const [changed] = useState(() =>
    changedSnoozeWait(allThreads, props.snoozing, { now: new Date().toISOString() }),
  );
  const heldIds = new Set(changed?.target.threadIds);
  const held = allThreads.filter(
    (thread) => thread.environmentId === environmentId && heldIds.has(thread.id),
  );
  const candidatesFor = (condition: OrchestrationV2SnoozeWaitCondition) =>
    snoozeWaitCandidates({ threads, environmentId, snoozing, condition, held });
  const [condition, setCondition] = useState<OrchestrationV2SnoozeWaitCondition>(
    () =>
      changed?.target.condition ?? (candidatesFor("finishes").length > 0 ? "finishes" : "settles"),
  );
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState(changed?.target.message ?? "");
  const messageId = useId();
  const [picked, setPicked] = useState<ReadonlySet<ThreadId>>(heldIds);
  const candidates = candidatesFor(condition);
  // A picked thread that finished while the dialog was open no longer holds the snooze.
  const threadIds = candidates.filter((thread) => picked.has(thread.id)).map(({ id }) => id);
  const query = search.trim().toLowerCase();
  const shown = candidates.filter((thread) => thread.title.toLowerCase().includes(query));
  const full = threadIds.length >= MAX_SNOOZE_WAIT_THREADS;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) finishCustomSnooze(null);
      }}
    >
      <DialogPopup className="sm:max-w-md">
        <form
          className="flex min-h-0 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            if (threadIds.length === 0) return;
            finishCustomSnooze({
              snoozedUntil: changed?.snoozedUntil ?? INDEFINITE_SNOOZE_UNTIL,
              waitFor: {
                condition,
                threadIds,
                ...(message.trim() ? { message: message.trim() } : {}),
              },
            });
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {changed === null ? <T>Snooze until thread</T> : <T>Change wait</T>}
            </DialogTitle>
            <DialogDescription>
              <T>Wakes when every thread you choose is done.</T>
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <div className="flex flex-col gap-4">
              <ToggleGroup
                aria-label={gt`Wake condition`}
                className="w-full *:flex-1"
                value={[condition]}
                onValueChange={(next) => {
                  const value = next[0];
                  if (value === "finishes" || value === "settles") setCondition(value);
                }}
              >
                <Toggle value="finishes">
                  <T>Finishes working</T>
                </Toggle>
                <Toggle value="settles">
                  <T>Is settled</T>
                </Toggle>
              </ToggleGroup>
              <Input
                autoFocus
                aria-label={gt`Search threads`}
                placeholder={gt`Search threads`}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              {shown.length === 0 ? (
                <p className="px-2 text-sm text-muted-foreground">
                  {candidates.length > 0 ? (
                    <T>No matching threads.</T>
                  ) : condition === "finishes" ? (
                    <T>No other threads are working.</T>
                  ) : (
                    <T>No other threads are open.</T>
                  )}
                </p>
              ) : (
                <ul className="flex flex-col">
                  {shown.map((thread) => {
                    const checked = picked.has(thread.id);
                    return (
                      <li key={thread.id}>
                        <label className="flex min-h-10 cursor-pointer items-center gap-2 rounded-md px-2 text-sm hover:bg-accent sm:min-h-9">
                          <Checkbox
                            checked={checked}
                            disabled={full && !checked}
                            onCheckedChange={(next) => {
                              const ids = new Set(picked);
                              if (next) ids.add(thread.id);
                              else ids.delete(thread.id);
                              setPicked(ids);
                            }}
                          />
                          <span className="min-w-0 truncate" dir={textDirection(thread.title)}>
                            {thread.title}
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
              <div className="flex flex-col gap-2">
                <Label htmlFor={messageId}>
                  <T>Message to send on wake (optional)</T>
                </Label>
                <Textarea
                  id={messageId}
                  rows={2}
                  maxLength={MAX_SNOOZE_WAIT_MESSAGE_CHARS}
                  placeholder={gt`The agent starts with this message`}
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                />
              </div>
            </div>
          </DialogPanel>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => finishCustomSnooze(null)}>
              <T>Cancel</T>
            </Button>
            <Button type="submit" disabled={threadIds.length === 0}>
              {changed === null ? <T context="verb">Snooze</T> : <T>Save</T>}
            </Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}
