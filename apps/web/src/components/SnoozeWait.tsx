import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { OrchestrationV2SnoozeWait } from "@t3tools/contracts/orchestrationV2";
import { T, useGT } from "gt-react";
import { CircleAlertIcon, HourglassIcon, LockIcon } from "lucide-react";
import type { MouseEvent } from "react";

import { useThreadShell } from "../state/entities";
import { threadsWaitingForAtom } from "../state/snoozeWaits";
import { textDirection } from "../textDirection";
import { Tooltip, TooltipPopup, TooltipTrigger } from "./ui/tooltip";
import { Menu, MenuGroup, MenuGroupLabel, MenuItem, MenuPopup, MenuTrigger } from "./ui/menu";

type Thread = Pick<EnvironmentThreadShell, "environmentId" | "snoozeWait">;
type OpenThread = (threadRef: ScopedThreadRef) => void;

const keepRowClick = (event: MouseEvent) => event.stopPropagation();

/** The wait ended because a thread failed, was stopped or was deleted. */
export const snoozeWaitEndedEarly = (wait: OrchestrationV2SnoozeWait | null | undefined) =>
  wait?.ended !== undefined && wait.ended.outcome !== "ready";

function useFirstWait(thread: Thread) {
  const wait = thread.snoozeWait;
  const firstId = wait?.ended === undefined ? wait?.threadIds[0] : wait.ended.threadId;
  const ref = firstId === undefined ? null : scopeThreadRef(thread.environmentId, firstId);
  return { wait, ref, shell: useThreadShell(ref) };
}

function useWaitLabel(title: string | undefined, count: number) {
  const gt = useGT();
  if (title === undefined) return gt`Waits for a thread`;
  return count > 1
    ? gt`Waits for ${{ title }} and ${{ more: count - 1 }} more`
    : gt`Waits for ${{ title }}`;
}

/** Names the thread a snooze waits for and opens it. */
export function SnoozeWaitBadge(props: { thread: Thread; onOpenThread: OpenThread }) {
  const { wait, ref, shell } = useFirstWait(props.thread);
  const label = useWaitLabel(shell?.title, wait?.threadIds.length ?? 0);
  if (wait == null || wait.ended !== undefined || ref === null) return null;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            disabled={shell === null}
            onClick={(event) => {
              event.stopPropagation();
              props.onOpenThread(ref);
            }}
            onDoubleClick={keepRowClick}
            className="inline-flex min-w-0 max-w-full shrink cursor-pointer items-center gap-1 rounded-sm text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-default"
          />
        }
      >
        <HourglassIcon aria-hidden className="size-3 shrink-0" />
        <span className="truncate" dir={textDirection(label)}>
          {label}
        </span>
      </TooltipTrigger>
      <TooltipPopup>{label}</TooltipPopup>
    </Tooltip>
  );
}

/** Counts the threads that wait for this one and lists them. */
export function ThreadsWaitingBadge(props: { threadKey: string; onOpenThread: OpenThread }) {
  const gt = useGT();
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
        {gt({
          context: "verb: this thread holds back that many other threads",
        })`Blocks ${{ count: waiting.length }}`}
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
  const gt = useGT();
  const { wait, shell } = useFirstWait(thread);
  const title = shell?.title;
  switch (wait?.ended?.outcome) {
    case undefined:
      return null;
    case "ready":
      return wait!.threadIds.length > 1
        ? gt`The threads it waited for are done`
        : gt`The thread it waited for is done`;
    case "failed":
      return title === undefined ? gt`A thread it waited for failed` : gt`${{ title }} failed`;
    case "stopped":
      return title === undefined
        ? gt`A thread it waited for was stopped`
        : gt`${{ title }} was stopped`;
    case "deleted":
      return gt`A thread it waited for was deleted`;
  }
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
