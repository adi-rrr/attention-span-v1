import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { ApiError } from "./api";
import { Text, TextInput, colors } from "./theme";
import { RecallRun } from "./components/RecallRun";
import { ReminderPickerModal } from "./components/ReminderPickerModal";
import { formatReminderTime } from "./reminders/format";
import { cancelLocalReminder, scheduleLocalReminder } from "./reminders/notifications";
import {
  addTextMemory,
  buildStudy,
  clock,
  fetchSession,
  fetchStudy,
  finishSession,
  pasteText,
  scheduleStudy,
  type RecallItem,
  type SessionDetail,
  type StudyPlan,
} from "./study";

type Props = {
  saveId: string;
  saveTitle: string;
  onClose: () => void;
};

type Mode =
  | { kind: "plan" }
  | { kind: "session"; session: SessionDetail; reading: boolean }
  | { kind: "recall"; sessionId: string; items: RecallItem[]; allDone: boolean }
  | { kind: "memory"; sessionId: string; allDone: boolean; recallNote: string | null }
  | { kind: "finished" };

const EVERY: { days: number; label: string }[] = [
  { days: 1, label: "Every day" },
  { days: 2, label: "Every 2 days" },
  { days: 3, label: "Every 3 days" },
  { days: 7, label: "Weekly" },
];

/**
 * Long content as sessions: split it into ~20-minute sittings, put them in
 * the calendar, do one, answer 2-3 questions from memory, and keep a line as
 * the memory of it. Finishing the last sitting marks the save done.
 */
export function StudyScreen({ saveId, saveTitle, onClose }: Props) {
  const [plan, setPlan] = useState<StudyPlan | null>(null);
  const [mode, setMode] = useState<Mode>({ kind: "plan" });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [needsText, setNeedsText] = useState(false);
  const [pasted, setPasted] = useState("");
  const [everyDays, setEveryDays] = useState(1);
  const [picking, setPicking] = useState(false);
  const [memory, setMemory] = useState("");

  const load = useCallback(async () => {
    try {
      setPlan(await fetchStudy(saveId));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load the sessions");
    } finally {
      setLoading(false);
    }
  }, [saveId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function run<T>(label: string, fn: () => Promise<T>): Promise<T | undefined> {
    setBusy(label);
    setError(null);
    try {
      return await fn();
    } catch (e) {
      if (e instanceof ApiError && (e.body as { code?: string } | null)?.code === "NO_TRANSCRIPT") {
        setNeedsText(true);
      }
      setError(e instanceof Error ? e.message : "Something went wrong");
      return undefined;
    } finally {
      setBusy(null);
    }
  }

  /** The phone's own reminder for the next open sitting (the server keeps the same one). */
  async function remindNext(p: StudyPlan) {
    const next = p.sessions.find((s) => !s.done_at);
    if (!next) {
      await cancelLocalReminder(saveId);
      return;
    }
    if (next.scheduled_at && new Date(next.scheduled_at).getTime() > Date.now()) {
      await scheduleLocalReminder({
        saveId,
        title: `Session ${next.idx + 1} of ${p.sessions.length} · ${next.minutes} min`,
        body: `${saveTitle}: ${next.title}`,
        fireAt: new Date(next.scheduled_at),
      });
    }
  }

  async function build() {
    const p = await run("Reading it and writing your questions…", () => buildStudy(saveId));
    if (p) {
      setPlan(p);
      setNeedsText(false);
    }
  }

  async function usePasted() {
    const ok = await run("Saving the text…", () => pasteText(saveId, pasted));
    if (ok !== undefined) await build();
  }

  async function schedule(start: Date) {
    setPicking(false);
    const p = await run("Scheduling…", () => scheduleStudy(saveId, start, everyDays));
    if (p) {
      setPlan(p);
      await remindNext(p);
    }
  }

  async function openSession(id: string) {
    const s = await run("Opening…", () => fetchSession(id));
    if (s) setMode({ kind: "session", session: s, reading: false });
  }

  async function finish(sessionId: string) {
    const r = await run("Saving…", () => finishSession(sessionId));
    if (!r) return;
    const p = await fetchStudy(saveId);
    setPlan(p);
    await remindNext(p);
    if (r.recall.length) setMode({ kind: "recall", sessionId, items: r.recall, allDone: r.all_done });
    else setMode({ kind: "memory", sessionId, allDone: r.all_done, recallNote: null });
  }

  async function keepMemory(sessionId: string, allDone: boolean) {
    if (memory.trim()) {
      const ok = await run("Keeping it…", () => addTextMemory(memory.trim(), saveId, sessionId));
      if (!ok) return;
    }
    setMemory("");
    setMode(allDone ? { kind: "finished" } : { kind: "plan" });
  }

  const header = (
    <View style={styles.nav}>
      <Pressable
        style={styles.roundBtn}
        onPress={() => (mode.kind === "plan" || mode.kind === "finished" ? onClose() : setMode({ kind: "plan" }))}
        accessibilityLabel="Back"
      >
        <Text style={styles.roundBtnText}>←</Text>
      </Pressable>
      <Text style={styles.navTitle} numberOfLines={1}>
        {saveTitle}
      </Text>
      <View style={styles.roundSpacer} />
    </View>
  );

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  const sessions = plan?.sessions ?? [];
  const done = sessions.filter((s) => s.done_at).length;
  const totalMin = sessions.reduce((a, s) => a + s.minutes, 0);
  const scheduled = sessions.some((s) => s.scheduled_at && !s.done_at);

  return (
    <View style={styles.wrap}>
      {header}
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {busy ? (
          <View style={styles.busy}>
            <ActivityIndicator color={colors.accent} />
            <Text style={styles.busyText}>{busy}</Text>
          </View>
        ) : null}

        {mode.kind === "plan" && sessions.length === 0 ? (
          <>
            <Text style={styles.h1}>Make it sessions</Text>
            <Text style={styles.body}>
              Intent splits this into sittings of about 20 minutes. After each one
              you answer 2 or 3 questions from memory, and they come back after a
              day, a week and a month so it sticks.
            </Text>
            {needsText ? (
              <>
                <Text style={styles.section}>Paste the text</Text>
                <Text style={styles.small}>
                  The article, the show notes or the transcript. Sharing the audio
                  or video file itself comes with the next app build.
                </Text>
                <TextInput
                  style={styles.paste}
                  value={pasted}
                  onChangeText={setPasted}
                  placeholder="Paste it here…"
                  multiline
                />
                <Pressable
                  style={[styles.primary, (!pasted.trim() || busy) && styles.disabled]}
                  disabled={!pasted.trim() || Boolean(busy)}
                  onPress={() => void usePasted()}
                >
                  <Text style={styles.primaryText}>Use this text</Text>
                </Pressable>
              </>
            ) : (
              <Pressable
                style={[styles.primary, busy && styles.disabled]}
                disabled={Boolean(busy)}
                onPress={() => void build()}
              >
                <Text style={styles.primaryText}>Split it into sessions</Text>
              </Pressable>
            )}
          </>
        ) : null}

        {mode.kind === "plan" && sessions.length > 0 ? (
          <>
            <Text style={styles.h1}>
              {done === sessions.length ? "All sessions done" : `${done} of ${sessions.length} done`}
            </Text>
            <Text style={styles.small}>
              About {totalMin} min in all{plan?.transcript ? ` · from ${sourceLabel(plan.transcript.source)}` : ""}
            </Text>
            <View style={styles.progress}>
              {sessions.map((s) => (
                <View key={s.id} style={[styles.pip, s.done_at && styles.pipDone]} />
              ))}
            </View>

            {sessions.map((s) => (
              <Pressable
                key={s.id}
                style={styles.sessionRow}
                onPress={() => void openSession(s.id)}
                disabled={Boolean(busy)}
              >
                <Text style={[styles.sessionIdx, s.done_at && styles.muted]}>{s.idx + 1}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.sessionTitle, s.done_at && styles.muted]}>{s.title}</Text>
                  <Text style={styles.small}>
                    {s.minutes} min
                    {s.start_s != null ? ` · starts at ${clock(s.start_s)}` : ""}
                    {s.done_at
                      ? " · done"
                      : s.scheduled_at
                        ? ` · ${formatReminderTime(s.scheduled_at)}`
                        : ""}
                  </Text>
                </View>
                <Text style={styles.chev}>{s.done_at ? "✓" : "›"}</Text>
              </Pressable>
            ))}

            {done < sessions.length ? (
              <>
                <Text style={styles.section}>{scheduled ? "Change the schedule" : "When will you do them?"}</Text>
                <View style={styles.chips}>
                  {EVERY.map((e) => (
                    <Pressable
                      key={e.days}
                      style={[styles.chip, everyDays === e.days && styles.chipOn]}
                      onPress={() => setEveryDays(e.days)}
                    >
                      <Text style={[styles.chipText, everyDays === e.days && styles.chipTextOn]}>{e.label}</Text>
                    </Pressable>
                  ))}
                </View>
                <Pressable
                  style={[styles.ghost, busy && styles.disabled]}
                  disabled={Boolean(busy)}
                  onPress={() => setPicking(true)}
                >
                  <Text style={styles.ghostText}>Pick when the next one starts</Text>
                </Pressable>
              </>
            ) : null}
          </>
        ) : null}

        {mode.kind === "session" ? (
          <>
            <Text style={styles.eyebrow}>
              Session {mode.session.idx + 1} of {mode.session.total} · {mode.session.minutes} min
            </Text>
            <Text style={styles.h1}>{mode.session.title}</Text>
            {mode.session.summary ? <Text style={styles.body}>{mode.session.summary}</Text> : null}

            {mode.session.open_url ? (
              <Pressable style={styles.ghost} onPress={() => void Linking.openURL(mode.session.open_url!)}>
                <Text style={styles.ghostText}>
                  {mode.session.start_s ? `Open at ${clock(mode.session.start_s)}` : "Open the original"}
                </Text>
              </Pressable>
            ) : null}
            {mode.session.text ? (
              <Pressable
                style={styles.ghost}
                onPress={() => setMode({ ...mode, reading: !mode.reading })}
              >
                <Text style={styles.ghostText}>{mode.reading ? "Hide the text" : "Read it here"}</Text>
              </Pressable>
            ) : null}
            {mode.reading ? <Text style={styles.reader}>{mode.session.text}</Text> : null}

            {!mode.session.done_at ? (
              <Pressable
                style={[styles.primary, busy && styles.disabled]}
                disabled={Boolean(busy)}
                onPress={() => void finish(mode.session.id)}
              >
                <Text style={styles.primaryText}>I finished this session</Text>
              </Pressable>
            ) : (
              <Text style={styles.small}>You finished this one.</Text>
            )}
          </>
        ) : null}

        {mode.kind === "recall" ? (
          <>
            <Text style={styles.eyebrow}>Before you go</Text>
            <Text style={styles.h1}>What do you remember?</Text>
            <RecallRun
              items={mode.items}
              onFinish={({ got, total }) =>
                setMode({
                  kind: "memory",
                  sessionId: mode.sessionId,
                  allDone: mode.allDone,
                  recallNote: `${got} of ${total} from memory.`,
                })
              }
            />
          </>
        ) : null}

        {mode.kind === "memory" ? (
          <>
            {mode.recallNote ? <Text style={styles.eyebrow}>{mode.recallNote}</Text> : null}
            <Text style={styles.h1}>Keep a moment of it</Text>
            <Text style={styles.body}>
              One line: what you'll use, or what surprised you. It comes back later
              as a throwback.
            </Text>
            <TextInput
              style={styles.paste}
              value={memory}
              onChangeText={setMemory}
              placeholder="The thing I'll actually do is…"
              multiline
            />
            <Pressable
              style={[styles.primary, busy && styles.disabled]}
              disabled={Boolean(busy)}
              onPress={() => void keepMemory(mode.sessionId, mode.allDone)}
            >
              <Text style={styles.primaryText}>{memory.trim() ? "Keep it" : "Skip"}</Text>
            </Pressable>
          </>
        ) : null}

        {mode.kind === "finished" ? (
          <>
            <Text style={styles.h1}>Done, start to finish.</Text>
            <Text style={styles.body}>
              That counts as acted on in your Mirror. The questions will still come
              back now and then, so it stays with you.
            </Text>
            <Pressable style={styles.primary} onPress={onClose}>
              <Text style={styles.primaryText}>Back</Text>
            </Pressable>
          </>
        ) : null}
      </ScrollView>

      <ReminderPickerModal
        visible={picking}
        title="When does the next session start?"
        busy={Boolean(busy)}
        onClose={() => setPicking(false)}
        onSave={(d) => void schedule(d)}
      />
    </View>
  );
}

function sourceLabel(source: string): string {
  if (source === "article") return "the article";
  if (source === "caption") return "the caption";
  if (source === "user_text") return "your text";
  if (source === "user_audio") return "your file";
  return "the transcript";
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  center: { flex: 1, justifyContent: "center", alignItems: "center" },
  nav: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 8 },
  roundBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  roundBtnText: { fontSize: 20, color: colors.ink },
  roundSpacer: { width: 44 },
  navTitle: { flex: 1, textAlign: "center", fontSize: 14, fontWeight: "700", color: colors.muted },
  scroll: { paddingBottom: 60 },
  error: { color: colors.danger, marginVertical: 8 },
  busy: { flexDirection: "row", alignItems: "center", gap: 10, marginVertical: 10 },
  busyText: { fontSize: 14, color: colors.muted },
  eyebrow: { marginTop: 12, fontSize: 13, fontWeight: "700", color: colors.orangeDeep },
  h1: { marginTop: 8, fontSize: 28, lineHeight: 33, fontWeight: "800", letterSpacing: -0.6, color: colors.ink },
  body: { marginTop: 8, fontSize: 16, lineHeight: 23, color: colors.inkSoft },
  small: { marginTop: 2, fontSize: 13, color: colors.muted },
  muted: { color: colors.faint },
  section: { marginTop: 24, marginBottom: 6, fontSize: 13, fontWeight: "700", color: colors.muted },
  paste: {
    marginTop: 10,
    minHeight: 120,
    maxHeight: 260,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 18,
    padding: 12,
    backgroundColor: colors.surface,
    fontSize: 15,
    color: colors.ink,
    textAlignVertical: "top",
  },
  primary: {
    marginTop: 16,
    minHeight: 56,
    borderRadius: 999,
    backgroundColor: colors.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryText: { color: "#FFF", fontWeight: "700", fontSize: 16 },
  ghost: {
    marginTop: 10,
    minHeight: 48,
    borderRadius: 999,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  ghostText: { color: colors.ink, fontWeight: "600", fontSize: 15 },
  disabled: { opacity: 0.5 },
  progress: { marginTop: 12, marginBottom: 8, flexDirection: "row", gap: 6 },
  pip: { flex: 1, height: 8, borderRadius: 4, backgroundColor: colors.stone },
  pipDone: { backgroundColor: colors.orange },
  sessionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  sessionIdx: { width: 24, fontSize: 20, fontWeight: "800", color: colors.ink },
  sessionTitle: { fontSize: 16, fontWeight: "700", color: colors.ink },
  chev: { fontSize: 20, color: colors.muted },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    paddingHorizontal: 14,
    minHeight: 40,
    justifyContent: "center",
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: colors.ink,
  },
  chipOn: { backgroundColor: colors.ink },
  chipText: { fontSize: 13, fontWeight: "600", color: colors.ink },
  chipTextOn: { color: "#FFF" },
  reader: { marginTop: 14, fontSize: 17, lineHeight: 27, color: colors.ink },
});
