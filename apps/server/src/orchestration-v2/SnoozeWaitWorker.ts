import { CommandId, MessageId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2DomainEvent } from "@t3tools/contracts/orchestrationV2";
import { routineSpan } from "@t3tools/shared/observability";
import { SNOOZE_WAIT_QUIET_MS, snoozeWaitEnd } from "@t3tools/shared/snoozeWait";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import * as DueHint from "../scheduling/DueHint.ts";
import * as Scheduler from "../scheduling/Scheduler.ts";
import { forkParked } from "../serverActivation.ts";
import { DispatchModeLimit } from "./DispatchModeLimit.ts";
import * as Orchestrator from "./Orchestrator.ts";
import * as ProjectionStore from "./ProjectionStore.ts";

// Events that can finish, settle or delete a thread; streaming items cannot.
const canEndWait = (event: OrchestrationV2DomainEvent) =>
  event.type.startsWith("thread.") ||
  event.type.startsWith("provider-thread.") ||
  event.type === "run.created" ||
  event.type === "run.updated" ||
  event.type === "turn-item.updated";

const makeSweep = Effect.gen(function* () {
  const projections = yield* ProjectionStore.ProjectionStoreV2;
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  const due = DueHint.make();
  let anyWaiting = true;
  yield* forkParked(
    Stream.runForEach(orchestrator.streamReactorEvents("withTurnItems"), (event) =>
      event.type === "thread.snoozed" || (anyWaiting && canEndWait(event))
        ? due.invalidate
        : Effect.void,
    ),
  );
  return Effect.fn("SnoozeWaitWorker.sweep", { attributes: routineSpan })(function* () {
    const now = yield* DateTime.now;
    const nowMs = DateTime.toEpochMillis(now);
    if (yield* due.isIdle(nowMs)) return;
    const readVersion = yield* due.version;
    const waits = yield* projections.getSnoozeWaits(now);
    let acted = false;
    let recheckAt = Infinity;
    for (const { id, snoozedAt, wait } of waits) {
      const shells = yield* Effect.forEach(wait.threadIds, projections.getThreadShell);
      const end = snoozeWaitEnd({ snoozedAt, now, target: wait, shells });
      if (end === null) {
        // Quiet threads send no event, so look again once the latest run is old enough.
        for (const shell of shells) {
          if (shell?.latestRunCompletedAt == null) continue;
          const quietAt = DateTime.toEpochMillis(shell.latestRunCompletedAt) + SNOOZE_WAIT_QUIET_MS;
          if (quietAt >= nowMs) recheckAt = Math.min(recheckAt, quietAt + 1);
        }
        continue;
      }
      acted = true;
      const snoozedAtIso = DateTime.formatIso(snoozedAt);
      if (end.outcome === "ready" && wait.message !== undefined) {
        // One id per snooze, so a repeated sweep cannot send it twice. The message ends the snooze.
        const key = `snooze-wait-message:${id}:${snoozedAtIso}`;
        const sent = yield* orchestrator
          .dispatch({
            type: "message.dispatch",
            commandId: CommandId.make(`server:${key}`),
            messageId: MessageId.make(`message:${key}`),
            threadId: id,
            text: wait.message,
            attachments: [],
            dispatchMode: { type: "queue_after_active" },
            createdBy: wait.messageLimit === undefined ? "user" : "agent",
            creationSource: "server",
          })
          .pipe(
            // An agent's message cannot start a thread that may do more than the agent could.
            Effect.provideService(DispatchModeLimit, wait.messageLimit),
            Effect.as(true),
            Effect.catchCause((cause) =>
              Effect.logWarning("orchestration-v2.snooze-wait.message-failed", {
                threadId: id,
                cause,
              }).pipe(Effect.as(false)),
            ),
          );
        if (sent) continue;
      }
      yield* orchestrator
        .dispatch({
          type: "thread.snooze-wait.end",
          commandId: CommandId.make(`server:snooze-wait-end:${id}:${nowMs}`),
          threadId: id,
          snoozedAt: snoozedAtIso,
          end,
        })
        .pipe(
          Effect.catchCause((cause) =>
            Effect.logWarning("orchestration-v2.snooze-wait.end-failed", { threadId: id, cause }),
          ),
        );
    }
    anyWaiting = waits.length > 0;
    // A sweep that acted, or failed to, re-checks on the next tick.
    if (!acted) yield* due.record(readVersion, recheckAt, nowMs);
  });
});

export const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    const sweep = yield* makeSweep;
    const scheduler = yield* Scheduler.Scheduler;
    yield* scheduler.register("snooze-wait", sweep());
  }),
);
