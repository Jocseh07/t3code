import { threadsWaitingByHolder } from "@t3tools/client-runtime/state/thread-snooze-wait";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import * as Option from "effect/Option";
import * as Atom from "effect/reactivity/Atom";

import { environmentThreadShells } from "./threads";

type Waiting = ReadonlyArray<EnvironmentThreadShell>;
const NONE: Waiting = [];

const sameThreads = (left: Waiting, right: Waiting) =>
  left.length === right.length &&
  left.every((thread, index) => {
    const other = right[index]!;
    return thread.id === other.id && thread.title === other.title;
  });

// Keeps each list until its threads or titles change, so other updates do not render the rows.
const waitingByHolderAtom = Atom.make((get) => {
  const previous = Option.getOrUndefined(get.self<ReadonlyMap<string, Waiting>>());
  const next = threadsWaitingByHolder(get(environmentThreadShells.threadShellsAtom), {
    now: new Date().toISOString(),
  });
  return new Map(
    [...next].map(([key, threads]) => {
      const held = previous?.get(key);
      return [key, held !== undefined && sameThreads(held, threads) ? held : threads] as const;
    }),
  );
});

/** The threads that stay snoozed until this thread is done, by its scoped key. */
export const threadsWaitingForAtom = Atom.family((threadKey: string) =>
  Atom.make((get) => get(waitingByHolderAtom).get(threadKey) ?? NONE),
);
