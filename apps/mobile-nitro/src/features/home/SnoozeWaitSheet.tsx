import { useAtomValue } from "@effect/atom-react";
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
import { msg } from "gt-i18n";
import { useNavigation, useRoute } from "nitro-ui-navigation";
import { Text, TextInput, View } from "nitro-ui-renderer";
import { useEffect, useState } from "react";

import { useMessages } from "../../i18n/messages.ts";
import type { DetailRoutes } from "../../routes.ts";
import { environmentThreadShells } from "../../state/threads.ts";
import { Button } from "../../ui/Button.tsx";
import { GroupedRow, GroupedSection } from "../../ui/Grouped.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { ScrollPage } from "../../ui/ScrollPage.tsx";
import { SegmentedControl } from "../../ui/SegmentedControl.tsx";
import { useTheme } from "../../ui/theme.ts";
import { finishSnoozeWait } from "./threadListActions.ts";

export function SnoozeWaitSheet() {
  const route = useRoute().params as DetailRoutes["SnoozeWait"];
  const { environmentId, threadIds: snoozingIds } = route;
  const navigation = useNavigation();
  const theme = useTheme();
  const m = useMessages();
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
  useEffect(() => () => finishSnoozeWait(route, undefined), [route]);
  const candidates = candidatesFor(condition);
  // A picked thread that finished while the sheet was open no longer holds the snooze.
  const threadIds = candidates.filter((thread) => picked.has(thread.id)).map(({ id }) => id);
  const query = search.trim().toLowerCase();
  const shown = candidates.filter((thread) => thread.title.toLowerCase().includes(query));
  const full = threadIds.length >= MAX_SNOOZE_WAIT_THREADS;
  const text = message.trim().slice(0, MAX_SNOOZE_WAIT_MESSAGE_CHARS);
  const inputStyle = { background: theme.inputBackground, cornerRadius: 12 };
  return (
    <ScrollPage lazy gap={14} paddingHorizontal={20} paddingTop={16} paddingBottom={32}>
      <SegmentedControl
        options={[
          { value: "finishes", label: m(msg("Finishes working")) },
          { value: "settles", label: m(msg("Is settled")) },
        ]}
        selected={condition}
        onSelect={setCondition}
      />
      {candidates.length > 8 ? (
        <View layout={{ paddingHorizontal: 12 }} style={inputStyle}>
          <TextInput
            layout={{ height: 48 }}
            placeholder={m(msg("Search threads"))}
            defaultValue={search}
            onTextChanged={(change) => setSearch(change.text)}
          />
        </View>
      ) : null}
      {shown.length === 0 ? (
        <Text color={theme.muted} fontSize={14}>
          {candidates.length > 0
            ? m(msg("No results"))
            : condition === "finishes"
              ? m(msg("No other threads are working."))
              : m(msg("No other threads are open."))}
        </Text>
      ) : (
        <GroupedSection separated>
          {shown.map((thread) => {
            const selected = picked.has(thread.id);
            return (
              <GroupedRow
                key={thread.id}
                title={thread.title}
                disabled={full && !selected}
                accessory={
                  selected ? (
                    <Icon name="checkmark" size={18} color={theme.working} />
                  ) : (
                    <View layout={{ width: 18 }} />
                  )
                }
                onPress={() => {
                  const ids = new Set(picked);
                  if (selected) ids.delete(thread.id);
                  else ids.add(thread.id);
                  setPicked(ids);
                }}
              />
            );
          })}
        </GroupedSection>
      )}
      <View layout={{ paddingHorizontal: 12, paddingTop: 8 }} style={inputStyle}>
        <TextInput
          layout={{ minHeight: 72 }}
          multiline
          placeholder={m(msg("Message to send on wake (optional)"))}
          defaultValue={message}
          onTextChanged={(change) => setMessage(change.text)}
        />
      </View>
      <Button
        label={
          changed === null ? m(msg({ context: "verb, confirm button" })`Snooze`) : m(msg("Save"))
        }
        fullWidth
        disabled={threadIds.length === 0}
        onPress={() => {
          finishSnoozeWait(route, {
            snoozedUntil: changed?.snoozedUntil ?? INDEFINITE_SNOOZE_UNTIL,
            waitFor: { condition, threadIds, ...(text ? { message: text } : {}) },
          });
          navigation.goBack();
        }}
      />
      <Button label={m(msg("Cancel"))} tone="text" onPress={() => navigation.goBack()} />
    </ScrollPage>
  );
}
