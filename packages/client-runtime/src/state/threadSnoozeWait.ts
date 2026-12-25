import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type {
  OrchestrationV2SnoozeWait,
  OrchestrationV2SnoozeWaitCondition,
  OrchestrationV2SnoozeWaitTarget,
} from "@t3tools/contracts/orchestrationV2";
import { isSnoozeWaitWorking } from "@t3tools/shared/snoozeWait";
import { msg, type M } from "gt-i18n";

import { scopedThreadKey, scopeThreadRef } from "../environment/scoped.ts";
import type { EnvironmentThreadShell } from "./models.ts";
import { effectiveSnoozed } from "./threadSettled.ts";

export const snoozeWaitTarget = (
  wait: OrchestrationV2SnoozeWait,
): OrchestrationV2SnoozeWaitTarget => ({
  condition: wait.condition,
  threadIds: wait.threadIds,
  ...(wait.message === undefined ? {} : { message: wait.message }),
});

/** The wait that holds a thread now, or null when it is awake or waits for a time only. */
export function activeSnoozeWait(
  thread: Pick<EnvironmentThreadShell, "snoozeWait"> & Parameters<typeof effectiveSnoozed>[0],
  options: { readonly now: string },
): OrchestrationV2SnoozeWait | null {
  const wait = thread.snoozeWait;
  return wait != null && wait.ended === undefined && effectiveSnoozed(thread, options)
    ? wait
    : null;
}

/**
 * Threads that can hold a snooze of `snoozing`: open ones on its environment that are not done yet.
 * `held` adds the threads a wait being changed already names, which the list may hide.
 */
export function snoozeWaitCandidates(input: {
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  readonly environmentId: EnvironmentId;
  readonly snoozing: ReadonlySet<ThreadId>;
  readonly condition: OrchestrationV2SnoozeWaitCondition;
  readonly held?: ReadonlyArray<EnvironmentThreadShell>;
}): ReadonlyArray<EnvironmentThreadShell> {
  const listed = new Set(input.threads);
  const hidden = (input.held ?? []).filter((thread) => !listed.has(thread));
  return [...input.threads, ...hidden].filter(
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

/** What a snoozed thread waits for. `title` is the first thread's, when it is known. */
export function snoozeWaitLabel(
  wait: Pick<OrchestrationV2SnoozeWait, "threadIds">,
  title: string | undefined,
  resolve: M,
): string {
  if (title === undefined) return resolve(msg("Waits for a thread"));
  const more = wait.threadIds.length - 1;
  return more > 0
    ? resolve(msg`Waits for ${{ title }} and ${{ more }} more`)
    : resolve(msg`Waits for ${{ title }}`);
}

export const threadsWaitingLabel = (count: number, resolve: M): string =>
  resolve(
    msg({
      context: "verb: this thread holds back that many other threads",
    })`Blocks ${{ count }}`,
  );

/** The wait ended because a thread failed, was stopped or was deleted. */
export const snoozeWaitEndedEarly = (wait: OrchestrationV2SnoozeWait | null | undefined) =>
  wait?.ended !== undefined && wait.ended.outcome !== "ready";

/** Why a wait ended. `title` is the title of the thread that ended it early. */
export function snoozeWaitEndLabel(
  wait: OrchestrationV2SnoozeWait,
  title: string | undefined,
  resolve: M,
): string | null {
  switch (wait.ended?.outcome) {
    case undefined:
      return null;
    case "ready":
      return wait.threadIds.length > 1
        ? resolve(msg("The threads it waited for are done"))
        : resolve(msg("The thread it waited for is done"));
    case "failed":
      return title === undefined
        ? resolve(msg("A thread it waited for failed"))
        : resolve(msg`${{ title }} failed`);
    case "stopped":
      return title === undefined
        ? resolve(msg("A thread it waited for was stopped"))
        : resolve(msg`${{ title }} was stopped`);
    case "deleted":
      return resolve(msg("A thread it waited for was deleted"));
  }
}

/** The wait line under each row that waits for a thread or holds others, by scoped thread key. */
export function snoozeWaitRowLabels(
  threads: ReadonlyArray<EnvironmentThreadShell>,
  options: { readonly now: string },
  resolve: M,
): ReadonlyMap<string, string> {
  const labels = new Map<string, string>();
  const waiting = threadsWaitingByHolder(threads, options);
  if (waiting.size === 0) return labels;
  const titles = new Map(
    threads.map((thread) => [
      scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
      thread.title,
    ]),
  );
  for (const [key, held] of waiting) labels.set(key, threadsWaitingLabel(held.length, resolve));
  for (const thread of new Set([...waiting.values()].flat())) {
    const wait = activeSnoozeWait(thread, options);
    if (wait === null) continue;
    const holder = scopedThreadKey(scopeThreadRef(thread.environmentId, wait.threadIds[0]!));
    const key = scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));
    labels.set(key, snoozeWaitLabel(wait, titles.get(holder), resolve));
  }
  return labels;
}

/** The wait a picker for `snoozing` starts from: the one it changes, or null for a new snooze. */
export function changedSnoozeWait(
  threads: ReadonlyArray<EnvironmentThreadShell>,
  snoozing: ReadonlyArray<{ readonly environmentId: EnvironmentId; readonly threadId: ThreadId }>,
  options: { readonly now: string },
): {
  readonly target: OrchestrationV2SnoozeWaitTarget;
  readonly snoozedUntil: string;
} | null {
  const ref = snoozing.length === 1 ? snoozing[0]! : null;
  const thread = threads.find(
    ({ environmentId, id }) => environmentId === ref?.environmentId && id === ref.threadId,
  );
  const wait = thread === undefined ? null : activeSnoozeWait(thread, options);
  if (thread?.snoozedUntil == null || wait === null) return null;
  return { target: snoozeWaitTarget(wait), snoozedUntil: thread.snoozedUntil };
}
