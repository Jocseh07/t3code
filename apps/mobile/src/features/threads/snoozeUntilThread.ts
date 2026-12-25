import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { activeSnoozeWait } from "@t3tools/client-runtime/state/thread-snooze-wait";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2SnoozeWaitTarget } from "@t3tools/contracts/orchestrationV2";

import { appAtomRegistry } from "../../state/atom-registry";
import { serverEnvironment } from "../../state/server";
import { environmentThreadShells } from "../../state/threads";

type Threads = ReadonlyArray<Pick<EnvironmentThreadShell, "environmentId" | "id">>;
type OnSnooze = (snoozedUntil: string, waitFor: OrchestrationV2SnoozeWaitTarget) => void;

export type SnoozeWaitRoute = {
  readonly environmentId: EnvironmentId;
  readonly threadIds: ReadonlyArray<ThreadId>;
};

// Route params have to be plain data, so the sheet reads its opener's callback from here.
let openRequest: { readonly route: SnoozeWaitRoute; readonly onSnooze: OnSnooze } | null = null;

export const submitSnoozeWait = (route: SnoozeWaitRoute, ...choice: Parameters<OnSnooze>): void => {
  if (openRequest?.route === route) openRequest.onSnooze(...choice);
};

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

export const canChangeSnoozeWait = (thread: EnvironmentThreadShell): boolean =>
  canSnoozeUntilThread([thread]) &&
  activeSnoozeWait(thread, { now: new Date().toISOString() }) !== null;

/** Opens the picker for a new wait, or for the one a single thread already has. */
export function chooseSnoozeUntilThread(
  threads: Threads,
  navigation: { readonly navigate: (name: "SnoozeWait", params: SnoozeWaitRoute) => void },
  onSnooze: OnSnooze,
): void {
  const environmentId = threads[0]?.environmentId;
  if (environmentId === undefined) return;
  const route = { environmentId, threadIds: threads.map((thread) => thread.id) };
  openRequest = { route, onSnooze };
  navigation.navigate("SnoozeWait", route);
}
