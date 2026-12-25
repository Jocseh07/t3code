import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type {
  OrchestrationV2SnoozeWait,
  OrchestrationV2SnoozeWaitCondition,
  OrchestrationV2SnoozeWaitTarget,
} from "@t3tools/contracts/orchestrationV2";
import { isSnoozeWaitWorking } from "@t3tools/shared/snoozeWait";

import { scopedThreadKey, scopeThreadRef } from "../environment/scoped.ts";
import type { EnvironmentThreadShell } from "./models.ts";
import { effectiveSnoozed } from "./threadSettled.ts";

export const snoozeWaitTarget = (
  wait: OrchestrationV2SnoozeWait,
): OrchestrationV2SnoozeWaitTarget => ({ condition: wait.condition, threadIds: wait.threadIds });

/** The wait that holds a thread now, or null when it is awake or waits for a time only. */
function activeSnoozeWait(
  thread: EnvironmentThreadShell,
  options: { readonly now: string },
): OrchestrationV2SnoozeWait | null {
  const wait = thread.snoozeWait;
  return wait != null && wait.ended === undefined && effectiveSnoozed(thread, options)
    ? wait
    : null;
}

/** Threads that can hold a snooze of `snoozing`: open ones on its environment that are not done yet. */
export function snoozeWaitCandidates(input: {
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  readonly environmentId: EnvironmentId;
  readonly snoozing: ReadonlySet<ThreadId>;
  readonly condition: OrchestrationV2SnoozeWaitCondition;
}): ReadonlyArray<EnvironmentThreadShell> {
  return input.threads.filter(
    (thread) =>
      thread.environmentId === input.environmentId &&
      !input.snoozing.has(thread.id) &&
      thread.settledOverride !== "settled" &&
      thread.archivedAt === null &&
      (input.condition === "settles" || isSnoozeWaitWorking(thread.source)),
  );
}

/** The threads each thread holds asleep, by the holder's scoped key. */
export function threadsWaitingByHolder(
  threads: ReadonlyArray<EnvironmentThreadShell>,
  options: { readonly now: string },
): ReadonlyMap<string, ReadonlyArray<EnvironmentThreadShell>> {
  const waiting = new Map<string, Array<EnvironmentThreadShell>>();
  for (const thread of threads) {
    const wait = activeSnoozeWait(thread, options);
    if (wait === null) continue;
    for (const threadId of new Set(wait.threadIds)) {
      const key = scopedThreadKey(scopeThreadRef(thread.environmentId, threadId));
      const held = waiting.get(key);
      if (held === undefined) waiting.set(key, [thread]);
      else held.push(thread);
    }
  }
  return waiting;
}
