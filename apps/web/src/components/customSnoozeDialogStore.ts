import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { OrchestrationV2SnoozeWaitTarget } from "@t3tools/contracts/orchestrationV2";
import { create } from "zustand";

export type SnoozeChoice = {
  readonly snoozedUntil: string;
  readonly waitFor?: OrchestrationV2SnoozeWaitTarget;
};
type Request = {
  readonly resolve: (choice: SnoozeChoice | null) => void;
  /** The threads being snoozed, when the user picks threads to wait for instead of a time. */
  readonly snoozing?: ReadonlyArray<ScopedThreadRef>;
};

export const useCustomSnoozeRequest = create<{ request: Request | null }>(() => ({
  request: null,
}));

export function requestCustomSnooze(
  snoozing?: ReadonlyArray<ScopedThreadRef>,
): Promise<SnoozeChoice | null> {
  useCustomSnoozeRequest.getState().request?.resolve(null);
  return new Promise((resolve) =>
    useCustomSnoozeRequest.setState({
      request: { resolve, ...(snoozing === undefined ? {} : { snoozing }) },
    }),
  );
}

export function finishCustomSnooze(choice: SnoozeChoice | null) {
  const request = useCustomSnoozeRequest.getState().request;
  useCustomSnoozeRequest.setState({ request: null });
  request?.resolve(choice);
}
