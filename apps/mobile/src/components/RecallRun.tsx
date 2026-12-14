import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Text, TextInput, colors } from "../theme";
import { answerRecall, type RecallItem, type RecallResult } from "../study";

type Props = {
  items: RecallItem[];
  /** Called once every question has been answered (or skipped). */
  onFinish: (summary: { got: number; total: number }) => void;
};

const RESULTS: { key: RecallResult; label: string; hint: string }[] = [
  { key: "missed", label: "Missed it", hint: "again tomorrow" },
  { key: "fuzzy", label: "Fuzzy", hint: "same gap again" },
  { key: "got_it", label: "Got it", hint: "longer gap" },
];

/**
 * Active recall, one question at a time: try to answer from memory first,
 * then see the model answer and say how it went. Trying before looking is
 * the part that makes it stick.
 */
export function RecallRun({ items, onFinish }: Props) {
  const [i, setI] = useState(0);
  const [answer, setAnswer] = useState("");
  const [revealed, setRevealed] = useState(false);
  const [got, setGot] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const item = items[i];
  if (!item) return null;

  async function grade(result: RecallResult) {
    setBusy(true);
    setError(null);
    try {
      await answerRecall(item!.id, result, answer.trim());
      const nextGot = got + (result === "got_it" ? 1 : 0);
      setGot(nextGot);
      if (i + 1 >= items.length) onFinish({ got: nextGot, total: items.length });
      else {
        setI(i + 1);
        setAnswer("");
        setRevealed(false);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save that");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.card}>
      <Text style={styles.count}>
        Question {i + 1} of {items.length}
        {item.save_title ? ` · ${item.save_title}` : ""}
      </Text>
      <Text style={styles.question}>{item.question}</Text>
      <TextInput
        style={styles.input}
        value={answer}
        onChangeText={setAnswer}
        placeholder="Answer from memory first…"
        multiline
        editable={!revealed}
      />
      {!revealed ? (
        <Pressable style={styles.primary} onPress={() => setRevealed(true)}>
          <Text style={styles.primaryText}>{answer.trim() ? "Check my answer" : "Show the answer"}</Text>
        </Pressable>
      ) : (
        <>
          <Text style={styles.answerLead}>The answer</Text>
          <Text style={styles.answer}>{item.answer}</Text>
          <Text style={styles.answerLead}>How did you do?</Text>
          <View style={styles.row}>
            {RESULTS.map((r) => (
              <Pressable
                key={r.key}
                style={[styles.grade, r.key === "got_it" && styles.gradeGood, busy && styles.disabled]}
                disabled={busy}
                onPress={() => void grade(r.key)}
              >
                <Text style={[styles.gradeText, r.key === "got_it" && styles.gradeGoodText]}>{r.label}</Text>
                <Text style={[styles.gradeHint, r.key === "got_it" && styles.gradeGoodText]}>{r.hint}</Text>
              </Pressable>
            ))}
          </View>
        </>
      )}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { paddingVertical: 16, borderTopWidth: 1.5, borderTopColor: colors.ink },
  count: { fontSize: 13, fontWeight: "700", color: colors.orangeDeep },
  question: { marginTop: 8, fontSize: 22, lineHeight: 28, fontWeight: "800", letterSpacing: -0.4, color: colors.ink },
  input: {
    marginTop: 14,
    minHeight: 96,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 18,
    padding: 12,
    backgroundColor: colors.surface,
    fontSize: 16,
    color: colors.ink,
    textAlignVertical: "top",
  },
  primary: {
    marginTop: 12,
    minHeight: 52,
    borderRadius: 999,
    backgroundColor: colors.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryText: { color: "#FFF", fontWeight: "700", fontSize: 16 },
  answerLead: { marginTop: 16, fontSize: 13, fontWeight: "700", color: colors.muted },
  answer: { marginTop: 4, fontSize: 16, lineHeight: 23, color: colors.ink },
  row: { marginTop: 8, flexDirection: "row", gap: 8 },
  grade: {
    flex: 1,
    minHeight: 60,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: colors.ink,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  gradeGood: { backgroundColor: colors.ink },
  gradeText: { fontSize: 14, fontWeight: "700", color: colors.ink },
  gradeHint: { fontSize: 11, color: colors.muted },
  gradeGoodText: { color: "#FFF" },
  disabled: { opacity: 0.5 },
  error: { marginTop: 8, color: colors.danger },
});
