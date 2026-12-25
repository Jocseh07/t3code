import {
  type OrchestrationV2SnoozeWaitEnd,
  type OrchestrationV2SnoozeWaitTarget,
  type OrchestrationV2ThreadShell,
} from "@t3tools/contracts/orchestrationV2";
import { backgroundWorkHoldsCompletion } from "./orchestrationV2PendingBackgroundWork.ts";
import * as DateTime from "effect/DateTime";

export type SnoozeWaitShell = Pick<
  OrchestrationV2ThreadShell,
  | "id"
  | "status"
  | "activeRunId"
  | "activityRunStatus"
  | "pendingBackgroundTasks"
  | "lastErrorClass"
  | "latestRunCompletedAt"
  | "settledOverride"
  | "archivedAt"
  | "deletedAt"
>;

/** A follow-up run can start moments after one ends, so a thread is done only after this long. */
export const SNOOZE_WAIT_QUIET_MS = 10_000;

// A usage limit pauses the work: the thread resumes after the reset, by itself or by hand.
const pausedByLimit = (shell: SnoozeWaitShell) =>
  shell.status === "failed" && shell.lastErrorClass === "usage_limit";

/** Whether a snooze that waits for this thread to finish still holds. */
export const isSnoozeWaitWorking = (shell: SnoozeWaitShell): boolean =>
  shell.activeRunId !== null ||
  shell.activityRunStatus != null ||
  shell.status === "queued" ||
  shell.status === "preparing" ||
  shell.status === "starting" ||
  shell.status === "running" ||
  shell.status === "waiting" ||
  backgroundWorkHoldsCompletion(shell.pendingBackgroundTasks ?? []) ||
  pausedByLimit(shell);

/**
 * How a snooze that waits for `shells` ends now, or null while it holds. A thread that is deleted,
 * fails or is stopped after the snooze ends the wait early, since its work may never complete.
 */
export function snoozeWaitEnd(input: {
  readonly snoozedAt: DateTime.Utc;
  readonly now: DateTime.Utc;
  readonly target: OrchestrationV2SnoozeWaitTarget;
  /** In the order of `target.threadIds`; null when the thread no longer exists. */
  readonly shells: ReadonlyArray<SnoozeWaitShell | null>;
}): OrchestrationV2SnoozeWaitEnd | null {
  const snoozedAtMs = DateTime.toEpochMillis(input.snoozedAt);
  const quietBeforeMs = DateTime.toEpochMillis(input.now) - SNOOZE_WAIT_QUIET_MS;
  let ready = true;
  for (const [index, shell] of input.shells.entries()) {
    const threadId = input.target.threadIds[index]!;
    if (shell === null || shell.deletedAt !== null) return { outcome: "deleted", threadId };
    if (shell.settledOverride === "settled" || shell.archivedAt !== null) continue;
    const completedAtMs =
      shell.latestRunCompletedAt == null
        ? null
        : DateTime.toEpochMillis(shell.latestRunCompletedAt);
    if (isSnoozeWaitWorking(shell) || (completedAtMs !== null && completedAtMs > quietBeforeMs)) {
      ready = false;
      continue;
    }
    const endedAfterSnooze = completedAtMs !== null && completedAtMs > snoozedAtMs;
    if (endedAfterSnooze && shell.status === "failed") return { outcome: "failed", threadId };
    if (endedAfterSnooze && shell.status === "interrupted") return { outcome: "stopped", threadId };
    if (input.target.condition === "settles") ready = false;
  }
  return ready ? { outcome: "ready" } : null;
}
