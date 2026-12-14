import { Image, Pressable, StyleSheet, View } from "react-native";
import { API_URL } from "../api";
import { Text, colors } from "../theme";
import type { Save } from "../types";

type Props = {
  save: Pick<Save, "media" | "media_kind">;
  height: number;
  /** Tap: open the full viewer, which stays open (carousels swipe there). */
  onOpen: () => void;
  /** Hold: show the whole post over the card until the finger lifts. */
  onPeekStart: () => void;
  onPeekEnd: () => void;
};

/**
 * The post's cover on the sorting card, so deciding needs no extra tap.
 * Hold for a quick look (reels play), tap to open it properly. Swipes are
 * untouched: a press turns into a swipe as soon as the finger moves.
 */
export function PostMedia({ save, height, onOpen, onPeekStart, onPeekEnd }: Props) {
  const slides = save.media ?? [];
  if (slides.length === 0) return null;

  const badge =
    save.media_kind === "video"
      ? "▶ Reel"
      : slides.length > 1
        ? `${slides.length} slides`
        : null;

  return (
    <View style={[styles.box, { height }]}>
      <Image
        source={{ uri: `${API_URL}${slides[0]}` }}
        style={StyleSheet.absoluteFill}
        resizeMode="cover"
        accessibilityIgnoresInvertColors
      />
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onOpen}
        onLongPress={onPeekStart}
        onPressOut={onPeekEnd}
        delayLongPress={280}
        accessibilityRole="imagebutton"
        accessibilityLabel="Hold to view the post, tap to open it"
      />
      <View pointerEvents="none" style={styles.overlay}>
        <View style={styles.pill}>
          <Text style={styles.pillText}>Hold to view the post</Text>
        </View>
        {badge ? (
          <View style={styles.pill}>
            <Text style={styles.pillText}>{badge}</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderRadius: 22,
    overflow: "hidden",
    backgroundColor: colors.peach,
  },
  overlay: {
    position: "absolute",
    left: 10,
    right: 10,
    top: 10,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "rgba(27, 42, 74, 0.72)",
  },
  pillText: { fontSize: 12, fontWeight: "700", color: "#FFFFFF" },
});
