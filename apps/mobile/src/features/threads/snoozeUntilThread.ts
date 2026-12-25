import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { snoozeWaitCandidates } from "@t3tools/client-runtime/state/thread-snooze-wait";
import {
  MAX_SNOOZE_WAIT_MESSAGE_CHARS,
  type OrchestrationV2SnoozeWaitCondition,
  type OrchestrationV2SnoozeWaitTarget,
} from "@t3tools/contracts/orchestrationV2";
import { INDEFINITE_SNOOZE_UNTIL } from "@t3tools/contracts/settings";
import { msg } from "gt-react-native";

import * as Dialog from "../../components/ui/Dialog";
import type { MessageResolver } from "../../i18n/messages";
import { appAtomRegistry } from "../../state/atom-registry";
import { serverEnvironment } from "../../state/server";
import { environmentThreadShells } from "../../state/threads";

type Threads = ReadonlyArray<Pick<EnvironmentThreadShell, "environmentId" | "id">>;

export const threadsUnderHeading = (threadKeys: ReadonlyArray<string>): Threads => {
  const keys = new Set(threadKeys);
  return appAtomRegistry
    .get(environmentThreadShells.threadShellsAtom)
    .filter((thread) => keys.has(`${thread.environmentId}:${thread.id}`));
};

/** A snooze can only wait for threads on its own machine, so every thread has to share one. */
export function canSnoozeUntilThread(threads: Threads): boolean {
  const environmentId = threads[0]?.environmentId;
  return (
    environmentId !== undefined &&
    threads.every((thread) => thread.environmentId === environmentId) &&
    appAtomRegistry.get(serverEnvironment.configValueAtom(environmentId))?.environment.capabilities
      .threadSnoozeWait === true
  );
}

/** Asks for the condition, the thread and an optional message, then snoozes. */
export function chooseSnoozeUntilThread(
  threads: Threads,
  m: MessageResolver,
  onSnooze: (snoozedUntil: string, waitFor: OrchestrationV2SnoozeWaitTarget) => void,
): void {
  const environmentId = threads[0]?.environmentId;
  if (environmentId === undefined) return;
  const title = m(msg("Snooze until thread"));
  const askMessage = (waitFor: OrchestrationV2SnoozeWaitTarget) =>
    Dialog.prompt({
      title: m(msg("Message to send on wake (optional)")),
      placeholder: m(msg("The agent starts with this message")),
      initialValue: "",
      confirmText: m(msg({ context: "verb, confirm button" })`Snooze`),
      onConfirm: (value) => {
        const message = value.trim().slice(0, MAX_SNOOZE_WAIT_MESSAGE_CHARS);
        onSnooze(INDEFINITE_SNOOZE_UNTIL, { ...waitFor, ...(message ? { message } : {}) });
      },
    });
  const askThread = (condition: OrchestrationV2SnoozeWaitCondition) => {
    const candidates = snoozeWaitCandidates({
      threads: appAtomRegistry.get(environmentThreadShells.visibleThreadShellsAtom),
      environmentId,
      snoozing: new Set(threads.map((thread) => thread.id)),
      condition,
    });
    if (candidates.length === 0) {
      Dialog.alert(
        title,
        condition === "finishes"
          ? m(msg("No other threads are working."))
          : m(msg("No other threads are open.")),
      );
      return;
    }
    Dialog.choose(
      title,
      candidates.map((thread) => ({
        text: thread.title,
        onPress: () => askMessage({ condition, threadIds: [thread.id] }),
      })),
    );
  };
  Dialog.choose(title, [
    { text: m(msg("Finishes working")), onPress: () => askThread("finishes") },
    { text: m(msg("Is settled")), onPress: () => askThread("settles") },
  ]);
}
