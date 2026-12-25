import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import {
  snoozeWaitEndedEarly,
  snoozeWaitEndLabel,
  snoozeWaitLabel,
  threadsWaitingLabel,
} from "@t3tools/client-runtime/state/thread-snooze-wait";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { T, useMessages, Var } from "gt-react";
import { CircleAlertIcon, LinkIcon, LockIcon } from "lucide-react";
import type { MouseEvent } from "react";

import { useThreadShell } from "../state/entities";
import { threadsWaitingForAtom } from "../state/snoozeWaits";
import { cn } from "../lib/utils";
import { textDirection } from "../textDirection";
import { Tooltip, TooltipPopup, TooltipTrigger } from "./ui/tooltip";
import { Menu, MenuGroup, MenuGroupLabel, MenuItem, MenuPopup, MenuTrigger } from "./ui/menu";

type Thread = Pick<EnvironmentThreadShell, "environmentId" | "snoozeWait">;
type OpenThread = (threadRef: ScopedThreadRef) => void;

const keepRowClick = (event: MouseEvent) => event.stopPropagation();

function useFirstWait(thread: Thread) {
  const wait = thread.snoozeWait;
  const firstId = wait?.ended === undefined ? wait?.threadIds[0] : wait.ended.threadId;
  const ref = firstId === undefined ? null : scopeThreadRef(thread.environmentId, firstId);
  return { wait, ref, shell: useThreadShell(ref) };
}

/** Names the thread a snooze waits for and opens it. */
export function SnoozeWaitBadge(props: {
  thread: Thread;
  onOpenThread: OpenThread;
  iconOnly?: boolean;
}) {
  const { wait, ref, shell } = useFirstWait(props.thread);
  const m = useMessages();
  if (wait == null || wait.ended !== undefined || ref === null) return null;
  const label = snoozeWaitLabel(wait, shell?.title, m);
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            disabled={shell === null}
            aria-label={label}
            onClick={(event) => {
              event.stopPropagation();
              props.onOpenThread(ref);
            }}
            onDoubleClick={keepRowClick}
            className={cn(
              "inline-flex cursor-pointer items-center gap-1 rounded-sm text-xs outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-default",
              props.iconOnly
                ? "-me-1.5 size-6 shrink-0 justify-center text-info-foreground"
                : "min-w-0 max-w-full shrink text-muted-foreground",
            )}
          />
        }
      >
        <LinkIcon aria-hidden className="size-3 shrink-0" />
        {props.iconOnly ? null : (
          <span className="truncate" dir={textDirection(label)}>
            {label}
          </span>
        )}
      </TooltipTrigger>
      <TooltipPopup>
        <span className="block">{label}</span>
        {wait.message === undefined ? null : (
          <span className="block max-w-72 wrap-break-word">
            <T>
              Then sends: <Var>{wait.message}</Var>
            </T>
          </span>
        )}
      </TooltipPopup>
    </Tooltip>
  );
}

/** Counts the threads that wait for this one and lists them. */
export function ThreadsWaitingBadge(props: { threadKey: string; onOpenThread: OpenThread }) {
  const m = useMessages();
  const waiting = useAtomValue(threadsWaitingForAtom(props.threadKey));
  if (waiting.length === 0) return null;
  return (
    <Menu>
      <MenuTrigger
        render={
          <button
            type="button"
            onClick={keepRowClick}
            onDoubleClick={keepRowClick}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-sm text-xs text-muted-foreground tabular-nums outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          />
        }
      >
        <LockIcon aria-hidden className="size-3" />
        {threadsWaitingLabel(waiting.length, m)}
      </MenuTrigger>
      <MenuPopup side="bottom" align="start">
        <MenuGroup>
          <MenuGroupLabel>
            <T>Waiting for this thread</T>
          </MenuGroupLabel>
          {waiting.map((thread) => (
            <MenuItem
              key={thread.id}
              onClick={(event) => {
                event.stopPropagation();
                props.onOpenThread(scopeThreadRef(thread.environmentId, thread.id));
              }}
            >
              <span className="max-w-64 truncate" dir={textDirection(thread.title)}>
                {thread.title}
              </span>
            </MenuItem>
          ))}
        </MenuGroup>
      </MenuPopup>
    </Menu>
  );
}

function useWaitEndLabel(thread: Thread): string | null {
  const m = useMessages();
  const { wait, shell } = useFirstWait(thread);
  return wait == null ? null : snoozeWaitEndLabel(wait, shell?.title, m);
}

export function SnoozeWaitEndLabel(props: { thread: Thread }) {
  const label = useWaitEndLabel(props.thread);
  return label === null ? null : (
    <span
      className={
        snoozeWaitEndedEarly(props.thread.snoozeWait)
          ? "min-w-0 truncate text-warning-foreground"
          : "min-w-0 truncate"
      }
      dir={textDirection(label)}
    >
      {label}
    </span>
  );
}

/** The row's hover card line for a wait that ended early. */
export function SnoozeWaitDetails(props: { thread: Thread }) {
  if (!snoozeWaitEndedEarly(props.thread.snoozeWait)) return null;
  return (
    <div className="flex min-w-0 items-center gap-2 text-warning">
      <CircleAlertIcon aria-hidden className="size-3 shrink-0 stroke-current" />
      <SnoozeWaitEndLabel thread={props.thread} />
    </div>
  );
}
