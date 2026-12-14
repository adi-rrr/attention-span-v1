import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Text, colors } from "../theme";
import { RecallRun } from "./RecallRun";
import {
  fetchDueRecall,
  fetchMemories,
  fetchThrowbacks,
  type Memory,
  type RecallItem,
} from "../study";

type Props = {
  /** Bumped by the Journal's pull-to-refresh. */
  refreshKey: number;
};

/**
 * The top of the Journal: questions that are due again (spaced recall),
 * throwbacks from a week, a month or a year ago, and recent memories.
 */
export function JournalLoop({ refreshKey }: Props) {
  const [due, setDue] = useState<RecallItem[]>([]);
  const [dueCount, setDueCount] = useState(0);
  const [running, setRunning] = useState(false);
  const [lastRun, setLastRun] = useState<string | null>(null);
  const [throwbacks, setThrowbacks] = useState<Memory[]>([]);
  const [memories, setMemories] = useState<Memory[]>([]);

  const load = useCallback(async () => {
    const [d, t, m] = await Promise.allSettled([fetchDueRecall(), fetchThrowbacks(), fetchMemories()]);
    if (d.status === "fulfilled") {
      setDue(d.value.items);
      setDueCount(d.value.due);
    }
    if (t.status === "fulfilled") setThrowbacks(t.value.items);
    if (m.status === "fulfilled") setMemories(m.value.items.slice(0, 5));
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  if (!running && !dueCount && !throwbacks.length && !memories.length && !lastRun) return null;

  return (
    <View style={styles.wrap}>
      {running ? (
        <RecallRun
          items={due}
          onFinish={({ got, total }) => {
            setRunning(false);
            setLastRun(`${got} of ${total} from memory. Nice.`);
            void load();
          }}
        />
      ) : dueCount ? (
        <View style={styles.dueCard}>
          <Text style={styles.dueTitle}>
            {dueCount} {dueCount === 1 ? "question is" : "questions are"} back
          </Text>
          <Text style={styles.dueText}>
            From what you studied. Answering from memory now is what makes it stick.
          </Text>
          <Pressable style={styles.dueBtn} onPress={() => setRunning(true)}>
            <Text style={styles.dueBtnText}>Answer them</Text>
          </Pressable>
        </View>
      ) : lastRun ? (
        <Text style={styles.note}>{lastRun}</Text>
      ) : null}

      {throwbacks.length ? (
        <>
          <Text style={styles.section}>Throwback</Text>
          {throwbacks.map((m) => (
            <MemoryRow key={m.id} m={m} lead={agoLabel(m.days_ago)} />
          ))}
        </>
      ) : null}

      {memories.length ? (
        <>
          <Text style={styles.section}>Memories</Text>
          {memories.map((m) => (
            <MemoryRow key={m.id} m={m} />
          ))}
        </>
      ) : null}
    </View>
  );
}

function MemoryRow({ m, lead }: { m: Memory; lead?: string }) {
  return (
    <View style={styles.memory}>
      <Text style={styles.when}>
        {lead ??
          new Date(m.created_at)
            .toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })
            .toLowerCase()}
        {m.kind === "voice" ? " · voice memo" : m.kind === "photo" ? " · photo" : ""}
      </Text>
      {m.text ? <Text style={styles.memoryText}>{m.text}</Text> : null}
      {m.save_title ? (
        <Text style={styles.source} numberOfLines={1}>
          {m.save_title}
        </Text>
      ) : null}
    </View>
  );
}

function agoLabel(days?: number): string {
  if (days === 7) return "a week ago";
  if (days === 30) return "a month ago";
  if (days === 90) return "three months ago";
  if (days === 365) return "a year ago";
  return "a while ago";
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 8 },
  dueCard: {
    marginTop: 8,
    padding: 16,
    borderRadius: 24,
    backgroundColor: colors.ink,
  },
  dueTitle: { fontSize: 22, fontWeight: "800", letterSpacing: -0.4, color: "#FFF" },
  dueText: { marginTop: 4, fontSize: 14, lineHeight: 20, color: "#D8DEEA" },
  dueBtn: {
    marginTop: 12,
    minHeight: 48,
    borderRadius: 999,
    backgroundColor: colors.highlight,
    alignItems: "center",
    justifyContent: "center",
  },
  dueBtnText: { fontSize: 15, fontWeight: "700", color: colors.ink },
  note: { marginTop: 8, fontSize: 14, fontWeight: "600", color: colors.muted },
  section: { marginTop: 20, marginBottom: 4, fontSize: 13, fontWeight: "700", color: colors.muted },
  memory: { paddingVertical: 12, borderTopWidth: 1, borderTopColor: colors.line },
  when: { fontSize: 13, fontWeight: "700", color: colors.orangeDeep },
  memoryText: { marginTop: 2, fontSize: 17, lineHeight: 23, fontWeight: "700", color: colors.ink },
  source: { marginTop: 4, fontSize: 13, color: colors.muted },
});
