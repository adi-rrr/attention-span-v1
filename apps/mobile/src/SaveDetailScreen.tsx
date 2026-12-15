import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { Text, TextInput, shadow } from "./theme";
import { api } from "./api";
import { confirmDestructive } from "./confirm";
import { displayTitle } from "./text";
import { labelOf, useCategories } from "./categories";
import { letGo, markDone, platformLabel, setCategory } from "./lifecycle";
import { CategoryPicker } from "./components/CategoryPicker";
import { PostViewer, canViewPost } from "./components/PostViewer";
import { ReminderPickerModal } from "./components/ReminderPickerModal";
import { formatReminderTime } from "./reminders/format";
import { cancelLocalReminder } from "./reminders/notifications";
import { cancelSaveReminder, upsertSaveReminder } from "./reminders/sync";
import type { CategoryKey, SaveDetail } from "./types";
import { StudyScreen } from "./StudyScreen";
import { STUDY_SESSIONS } from "./features";
import { STUDY_CATEGORIES } from "./study";

type Props = {
  saveId: string;
  onClose: () => void;
};

export function SaveDetailScreen({ saveId, onClose }: Props) {
  const categories = useCategories();
  const [save, setSave] = useState<SaveDetail | null>(null);
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The post opens inside the app, as in the sorting deck, not in Instagram.
  const [viewing, setViewing] = useState(false);
  const [picker, setPicker] = useState(false);
  const [reminderPicker, setReminderPicker] = useState(false);
  // Long content opens as ~20-minute sessions with recall (StudyScreen).
  const [studying, setStudying] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const detail = await api<SaveDetail>(`/saves/${saveId}`);
      setSave(detail);
      setNote(detail.user_note ?? "");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load save");
    } finally {
      setLoading(false);
    }
  }, [saveId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function patch(body: Record<string, unknown>, thenClose = false) {
    setBusy(true);
    setError(null);
    try {
      await api(`/saves/${saveId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      if (thenClose) onClose();
      else await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Update failed");
    } finally {
      setBusy(false);
    }
  }

  // The same categories as the inbox and Kept, so a change here moves it in Kept.
  async function changeCategory(key: CategoryKey) {
    setPicker(false);
    setBusy(true);
    setError(null);
    try {
      await setCategory(saveId, key);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't change the category");
    } finally {
      setBusy(false);
    }
  }

  async function finish() {
    setBusy(true);
    setError(null);
    try {
      await markDone(saveId);
      await cancelLocalReminder(saveId);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Update failed");
    } finally {
      setBusy(false);
    }
  }

  function confirmLetGo() {
    confirmDestructive(
      "Let this go?",
      "It's deleted for good, and counted as a clean choice in your Mirror.",
      "Let go",
      () => {
        void (async () => {
          setBusy(true);
          try {
            await cancelLocalReminder(saveId);
            await letGo(saveId);
            onClose();
          } catch (e) {
            setError(e instanceof Error ? e.message : "Couldn't let go");
            setBusy(false);
          }
        })();
      },
    );
  }

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }

  if (!save) {
    return (
      <View style={styles.center}>
        <Text style={styles.error}>{error ?? "Not found"}</Text>
        <Pressable onPress={onClose}>
          <Text style={styles.link}>Back</Text>
        </Pressable>
      </View>
    );
  }

  if (studying) {
    return (
      <StudyScreen
        saveId={saveId}
        saveTitle={displayTitle(save)}
        onClose={() => {
          setStudying(false);
          void load();
        }}
      />
    );
  }

  return (
    <View style={styles.wrap}>
      <View pointerEvents="none" style={styles.glow} />
      <View style={styles.nav}>
        <Pressable
          style={styles.roundBtn}
          onPress={onClose}
          accessibilityLabel="Back"
        >
          <Text style={styles.roundBtnText}>←</Text>
        </Pressable>
        {save.reminder?.fire_at ? (
          <View style={styles.whenPill}>
            <Text style={styles.whenPillText}>
              {formatReminderTime(save.reminder.fire_at)}
            </Text>
          </View>
        ) : null}
        <View style={styles.roundSpacer} />
      </View>
      <ScrollView contentContainerStyle={styles.scroll}>
        {error ? <Text style={styles.error}>{error}</Text> : null}

        {save.plan_text ? (
          <>
            <Text style={styles.quoteLead}>Your next step</Text>
            <Text style={styles.quote}>“{save.plan_text}”</Text>
          </>
        ) : save.takeaway ? (
          <>
            <Text style={styles.quoteLead}>What you took from it</Text>
            <Text style={styles.quote}>“{save.takeaway}”</Text>
          </>
        ) : null}

        <View style={styles.saveCard}>
          <View style={styles.thumb} />
          <View style={styles.saveCardBody}>
            <Text style={styles.title} numberOfLines={3}>
              {displayTitle(save)}
            </Text>
            <Text style={styles.meta}>
              {platformLabel(save.platform)} · {labelOf(categories, save.category ?? "other")}
              {save.status === "done" ? " · Done" : ""}
            </Text>
          </View>
        </View>

        {canViewPost(save) ? (
          <Pressable
            style={styles.linkBtn}
            onPress={() => setViewing(true)}
          >
            <Text style={styles.linkBtnText}>View post</Text>
          </Pressable>
        ) : null}

        {STUDY_SESSIONS &&
        (STUDY_CATEGORIES.has(save.category ?? "") || save.plan_text?.startsWith("Session ")) ? (
          <Pressable
            style={[styles.btn, styles.btnPrimary]}
            onPress={() => setStudying(true)}
          >
            <Text style={styles.btnPrimaryText}>
              {save.plan_text?.startsWith("Session ") ? "Open sessions" : "Make it sessions"}
            </Text>
          </Pressable>
        ) : null}

        <Text style={styles.section}>Note</Text>
        <TextInput
          style={styles.note}
          value={note}
          onChangeText={setNote}
          placeholder="Add a note…"
          placeholderTextColor="#6B7790"
          multiline
        />
        <Pressable
          style={[styles.btn, styles.btnGhost, busy && styles.disabled]}
          onPress={() => void patch({ user_note: note.trim() || null })}
          disabled={busy}
        >
          <Text style={styles.btnGhostText}>Save note</Text>
        </Pressable>

        <Pressable
          style={[styles.btn, styles.btnGhost, busy && styles.disabled]}
          onPress={() => setPicker(true)}
          disabled={busy}
        >
          <Text style={styles.btnGhostText}>Change category</Text>
        </Pressable>

        <Text style={styles.section}>Reminder</Text>
        <Text style={styles.meta}>
          {save.reminder?.fire_at
            ? formatReminderTime(save.reminder.fire_at)
            : "None"}
        </Text>
        <Pressable
          style={[styles.btn, styles.btnGhost, busy && styles.disabled]}
          onPress={() => setReminderPicker(true)}
          disabled={busy}
        >
          <Text style={styles.btnGhostText}>
            {save.reminder ? "Change reminder" : "Add reminder"}
          </Text>
        </Pressable>

        {save.status !== "done" ? (
          <Pressable
            style={[styles.btn, styles.btnPrimary, busy && styles.disabled]}
            onPress={() => void finish()}
            disabled={busy}
          >
            <Text style={styles.btnPrimaryText}>I did it</Text>
          </Pressable>
        ) : null}

        <Pressable
          style={[styles.btn, styles.btnDanger, busy && styles.disabled]}
          onPress={confirmLetGo}
          disabled={busy}
        >
          <Text style={styles.btnDangerText}>Let go</Text>
        </Pressable>
      </ScrollView>

      <CategoryPicker
        visible={picker}
        selected={save.category ?? "other"}
        onPick={(key) => void changeCategory(key)}
        onClose={() => setPicker(false)}
      />
      <ReminderPickerModal
        visible={reminderPicker}
        initialDate={
          save.reminder?.fire_at ? new Date(save.reminder.fire_at) : null
        }
        allowClear={Boolean(save.reminder)}
        busy={busy}
        onClose={() => setReminderPicker(false)}
        onSave={(date) => {
          void (async () => {
            setBusy(true);
            setError(null);
            try {
              const { notified } = await upsertSaveReminder({
                saveId,
                title: save.title || save.source_url || "Saved item",
                body: save.user_note,
                fireAt: date,
              });
              setReminderPicker(false);
              await load();
              if (!notified) {
                setError(
                  "Reminder saved, but notifications are off on this device.",
                );
              }
            } catch (e) {
              setError(e instanceof Error ? e.message : "Could not set reminder");
            } finally {
              setBusy(false);
            }
          })();
        }}
        onClear={() => {
          void (async () => {
            setBusy(true);
            setError(null);
            try {
              await cancelSaveReminder(saveId);
              setReminderPicker(false);
              await load();
            } catch (e) {
              setError(e instanceof Error ? e.message : "Could not remove reminder");
            } finally {
              setBusy(false);
            }
          })();
        }}
      />
      <PostViewer save={viewing ? save : null} onClose={() => setViewing(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, overflow: "hidden" },
  glow: {
    position: "absolute",
    top: 40,
    alignSelf: "center",
    width: 320,
    height: 320,
    borderRadius: 160,
    backgroundColor: "#FFE1CC",
    opacity: 0.45,
  },
  center: { flex: 1, justifyContent: "center", alignItems: "center" },
  nav: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  roundBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#F4F6FA",
    alignItems: "center",
    justifyContent: "center",
  },
  roundBtnText: { fontSize: 20, color: "#1B2A4A" },
  roundSpacer: { width: 44 },
  whenPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: "#F4F6FA",
  },
  whenPillText: { fontSize: 13, fontWeight: "700", color: "#1B2A4A" },
  scroll: { paddingBottom: 40 },
  quoteLead: {
    marginTop: 28,
    textAlign: "center",
    fontSize: 15,
    fontWeight: "600",
    color: "#2E3D5C",
  },
  quote: {
    marginTop: 12,
    marginBottom: 28,
    marginHorizontal: 4,
    textAlign: "center",
    fontSize: 28,
    lineHeight: 34,
    fontWeight: "800",
    letterSpacing: -0.6,
    color: "#1B2A4A",
  },
  saveCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: 24,
    backgroundColor: "#F4F6FA",
    ...shadow,
  },
  thumb: {
    width: 60,
    height: 60,
    borderRadius: 18,
    backgroundColor: "#FFE1CC",
  },
  saveCardBody: { flex: 1 },
  title: { fontSize: 15, lineHeight: 20, fontWeight: "700", color: "#1B2A4A" },
  meta: {
    marginTop: 2,
    fontSize: 12,
    color: "#4A5873",
    textTransform: "capitalize",
  },
  error: { color: "#B3261E", marginBottom: 8 },
  link: { marginTop: 12, color: "#1B2A4A", fontWeight: "600" },
  linkBtn: {
    marginTop: 14,
    backgroundColor: "#F4F6FA",
    minHeight: 48,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  linkBtnText: { color: "#1B2A4A", fontWeight: "600", fontSize: 15 },  section: {
    marginTop: 22,
    marginBottom: 8,
    fontSize: 13,
    fontWeight: "700",
    color: "#4A5873",

  },
  note: {
    minHeight: 88,
    borderWidth: 1,
    borderColor: "#E3E8F0",
    borderRadius: 18,
    padding: 12,
    backgroundColor: "#F4F6FA",
    fontSize: 16,
    color: "#1B2A4A",
    textAlignVertical: "top",
  },
  btn: {
    marginTop: 10,
    minHeight: 48,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  btnPrimary: { backgroundColor: "#1B2A4A", minHeight: 56 },
  btnPrimaryText: { color: "#FFF", fontWeight: "700", fontSize: 16 },
  btnGhost: { backgroundColor: "#F4F6FA" },
  btnGhostText: { color: "#1B2A4A", fontWeight: "600" },
  btnDanger: { backgroundColor: "#FBE3DF" },
  btnDangerText: { color: "#B3261E", fontWeight: "600" },
  disabled: { opacity: 0.5 },
});
