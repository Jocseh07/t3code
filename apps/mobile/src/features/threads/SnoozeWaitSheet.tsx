import { useAtomValue } from "@effect/atom-react";
import { useNavigation, type StaticScreenProps } from "@react-navigation/native";
import {
  changedSnoozeWait,
  snoozeWaitCandidates,
} from "@t3tools/client-runtime/state/thread-snooze-wait";
import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import {
  MAX_SNOOZE_WAIT_MESSAGE_CHARS,
  MAX_SNOOZE_WAIT_THREADS,
  type OrchestrationV2SnoozeWaitCondition,
} from "@t3tools/contracts/orchestrationV2";
import { INDEFINITE_SNOOZE_UNTIL } from "@t3tools/contracts/settings";
import { useGT } from "gt-react-native";
import { useState } from "react";

import { AppText, AppTextInput } from "../../components/ui/AppText";
import { FitSheet } from "../../components/ui/FitSheet";
import { ListChoiceRow } from "../../components/ui/ListChoiceRow";
import { ListSection } from "../../components/ui/ListSection";
import { SegmentedControl } from "../../components/ui/SegmentedControl";
import { SheetHeader } from "../../components/ui/SheetHeader";
import { environmentThreadShells } from "../../state/threads";
import { submitSnoozeWait, type SnoozeWaitRoute } from "./snoozeUntilThread";

const INPUT_CLASS_NAME = "min-h-12 rounded-xl bg-subtle px-4 text-base";

export function SnoozeWaitSheet({ route }: StaticScreenProps<SnoozeWaitRoute>) {
  const { environmentId, threadIds: snoozingIds } = route.params;
  const gt = useGT();
  const navigation = useNavigation();
  const threads = useAtomValue(environmentThreadShells.visibleThreadShellsAtom);
  const allThreads = useAtomValue(environmentThreadShells.threadShellsAtom);
  const [changed] = useState(() =>
    changedSnoozeWait(
      allThreads,
      snoozingIds.map((threadId) => ({ environmentId, threadId })),
      { now: new Date().toISOString() },
    ),
  );
  const heldIds = new Set(changed?.target.threadIds);
  const held = allThreads.filter(
    (thread) => thread.environmentId === environmentId && heldIds.has(thread.id),
  );
  const candidatesFor = (condition: OrchestrationV2SnoozeWaitCondition) =>
    snoozeWaitCandidates({
      threads,
      environmentId,
      snoozing: new Set(snoozingIds),
      condition,
      held,
    });
  const [condition, setCondition] = useState<OrchestrationV2SnoozeWaitCondition>(
    () =>
      changed?.target.condition ?? (candidatesFor("finishes").length > 0 ? "finishes" : "settles"),
  );
  const [picked, setPicked] = useState<ReadonlySet<ThreadId>>(heldIds);
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState(changed?.target.message ?? "");
  const candidates = candidatesFor(condition);
  // A picked thread that finished while the sheet was open no longer holds the snooze.
  const threadIds = candidates.filter((thread) => picked.has(thread.id)).map(({ id }) => id);
  const query = search.trim().toLowerCase();
  const shown = candidates.filter((thread) => thread.title.toLowerCase().includes(query));
  const full = threadIds.length >= MAX_SNOOZE_WAIT_THREADS;
  const text = message.trim();
  return (
    <FitSheet
      avoidsKeyboard
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      header={
        <SheetHeader
          title={changed === null ? gt`Snooze until thread` : gt`Change wait`}
          onCancel={() => navigation.goBack()}
          confirm={{
            label: changed === null ? gt({ context: "verb, confirm button" })`Snooze` : gt`Save`,
            disabled: threadIds.length === 0,
            onPress: () => {
              submitSnoozeWait(route.params, changed?.snoozedUntil ?? INDEFINITE_SNOOZE_UNTIL, {
                condition,
                threadIds,
                ...(text ? { message: text } : {}),
              });
              navigation.goBack();
            },
          }}
        />
      }
    >
      <SegmentedControl
        options={[
          { value: "finishes", label: gt`Finishes working` },
          { value: "settles", label: gt`Is settled` },
        ]}
        selected={condition}
        onSelect={setCondition}
      />
      {candidates.length > 8 ? (
        <AppTextInput
          className={INPUT_CLASS_NAME}
          autoCorrect={false}
          accessibilityLabel={gt`Search threads`}
          placeholder={gt`Search threads`}
          value={search}
          onChangeText={setSearch}
        />
      ) : null}
      {shown.length === 0 ? (
        <AppText className="px-2 text-sm text-foreground-muted">
          {candidates.length > 0
            ? gt`No results`
            : condition === "finishes"
              ? gt`No other threads are working.`
              : gt`No other threads are open.`}
        </AppText>
      ) : (
        <ListSection separated>
          {shown.map((thread) => {
            const selected = picked.has(thread.id);
            return (
              <ListChoiceRow
                key={thread.id}
                multiple
                label={thread.title}
                selected={selected}
                disabled={full && !selected}
                onPress={() => {
                  const ids = new Set(picked);
                  if (selected) ids.delete(thread.id);
                  else ids.add(thread.id);
                  setPicked(ids);
                }}
              />
            );
          })}
        </ListSection>
      )}
      <AppTextInput
        className={`${INPUT_CLASS_NAME} py-3`}
        multiline
        maxLength={MAX_SNOOZE_WAIT_MESSAGE_CHARS}
        accessibilityLabel={gt`Message to send on wake (optional)`}
        placeholder={gt`Message to send on wake (optional)`}
        value={message}
        onChangeText={setMessage}
      />
    </FitSheet>
  );
}
