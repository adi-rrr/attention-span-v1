import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { api } from "../api";
import { colors } from "../theme";

type CodeInfo = { code: string; expires_at: string; page: string };

/**
 * Beta: save posts by sending them to the Intent Instagram page as a direct
 * message. The person links their Instagram account once by DMing a code.
 */
export function InstagramLinkSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const [linked, setLinked] = useState<boolean | null>(null);
  const [info, setInfo] = useState<CodeInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function copyCode() {
    if (!info) return;
    try {
      await Clipboard.setStringAsync(info.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Couldn't copy. Press and hold the code instead.");
    }
  }

  const check = useCallback(async () => {
    try {
      const res = await api<{ linked: boolean }>("/instagram/link");
      setLinked(res.linked);
      if (res.linked) setInfo(null);
    } catch {
      setError("Couldn't check the connection. Try again.");
    }
  }, []);

  useEffect(() => {
    if (!visible) return;
    setError(null);
    setInfo(null);
    setLinked(null);
    void check();
  }, [visible, check]);

  // While a code is showing, watch for the DM to arrive.
  useEffect(() => {
    if (!visible || !info || linked) return;
    const timer = setInterval(() => void check(), 3000);
    return () => clearInterval(timer);
  }, [visible, info, linked, check]);

  async function getCode() {
    setBusy(true);
    setError(null);
    try {
      setInfo(await api<CodeInfo>("/instagram/link-code", { method: "POST" }));
    } catch {
      setError("Couldn't make a code. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    setBusy(true);
    try {
      await api("/instagram/link", { method: "DELETE" });
      setLinked(false);
      setInfo(null);
    } catch {
      setError("Couldn't disconnect. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const page = info?.page ?? "intentmaxxing";

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <Text style={styles.title}>Save by DM</Text>
          <Text style={styles.beta}>Beta</Text>

          {linked === null && !error ? <ActivityIndicator color={colors.ink} /> : null}

          {linked ? (
            <>
              <Text style={styles.body}>
                Connected. Send any post, reel or ad to @{page} on Instagram and it lands in your inbox.
              </Text>
              <Pressable style={styles.secondary} onPress={() => void disconnect()} disabled={busy}>
                <Text style={styles.secondaryText}>Disconnect</Text>
              </Pressable>
            </>
          ) : null}

          {linked === false && !info ? (
            <>
              <Text style={styles.body}>
                Instagram won't let some posts, like ads, be shared straight to the app. Instead, send them to @{page} as a
                message. First, connect your Instagram account:
              </Text>
              <Pressable style={styles.primary} onPress={() => void getCode()} disabled={busy}>
                <Text style={styles.primaryText}>{busy ? "Making a code…" : "Get my code"}</Text>
              </Pressable>
            </>
          ) : null}

          {linked === false && info ? (
            <>
              <Text style={styles.body}>On Instagram, send this code to @{page} as a message:</Text>
              <Text selectable style={styles.code}>
                {info.code}
              </Text>
              <Pressable style={styles.primary} onPress={() => void copyCode()} accessibilityRole="button">
                <Text style={styles.primaryText}>{copied ? "Copied ✓" : "Copy code"}</Text>
              </Pressable>
              <Text style={styles.hint}>It works for 15 minutes. This screen updates when it arrives.</Text>
            </>
          ) : null}

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <Pressable style={styles.close} onPress={onClose}>
            <Text style={styles.closeText}>Close</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: colors.bg,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    paddingBottom: 36,
    gap: 12,
  },
  title: { fontSize: 24, fontWeight: "800", letterSpacing: -0.5, color: colors.ink },
  beta: { fontSize: 12, fontWeight: "700", color: colors.muted, textTransform: "uppercase" },
  body: { fontSize: 15, lineHeight: 21, color: colors.ink },
  hint: { fontSize: 13, color: colors.muted },
  code: {
    fontSize: 28,
    fontWeight: "800",
    letterSpacing: 1,
    color: colors.ink,
    backgroundColor: colors.highlight,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 14,
    textAlign: "center",
    overflow: "hidden",
  },
  primary: {
    minHeight: 48,
    borderRadius: 999,
    backgroundColor: colors.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryText: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  secondary: {
    minHeight: 44,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryText: { color: colors.muted, fontSize: 14, fontWeight: "600" },
  error: { color: colors.danger, fontSize: 14 },
  close: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  closeText: { color: colors.muted, fontSize: 14, fontWeight: "600" },
});
