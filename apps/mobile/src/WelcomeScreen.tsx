import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import Svg, { G, Path, Rect, Text as SvgText } from "react-native-svg";
import { Ember } from "./doodles";
import { Text, colors, displayFont, scriptFont } from "./theme";

type Props = {
  /** "Start doing": go to log in / sign up. */
  onStart: () => void;
};

/**
 * First screen for anyone signed out (Paper & Navy · Welcome B): the whole
 * idea in three doodled steps. Save in one tap, it melts over 7 days, then
 * use it or it's crumpled into Let go.
 */
export function WelcomeScreen({ onStart }: Props) {
  const [howOpen, setHowOpen] = useState(false);

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Text style={styles.wordmark} accessibilityRole="header">
            INTENT<Text style={styles.wordmarkDot}>.</Text>
          </Text>
          <Text style={styles.tagline}>less scrolling. more doing.</Text>
        </View>

        <Panel
          n={1}
          title="Save in one tap"
          body="Share any Instagram post. It lands here, not in a pile."
          art={<SaveArt />}
        />
        <Panel
          n={2}
          title="It melts in 7 days"
          body="Day by day it melts. Untouched by day 7? It's crumpled into Let go."
          art={<MeltArt />}
        />
        <Panel
          n={3}
          title="Use it, or let it go"
          body="Do it, plan it or keep the lesson. The rest goes to Let go."
          art={<KeepArt />}
          tinted
        />
      </ScrollView>

      <View style={styles.buttons}>
        <Pressable
          style={styles.ghostBtn}
          onPress={() => setHowOpen(true)}
          accessibilityRole="button"
        >
          <Text style={styles.ghostText}>How it works</Text>
        </Pressable>
        <Pressable style={styles.solidBtn} onPress={onStart} accessibilityRole="button">
          <Text style={styles.solidText}>Start doing</Text>
        </Pressable>
      </View>

      <HowItWorks
        visible={howOpen}
        onClose={() => setHowOpen(false)}
        onStart={() => {
          setHowOpen(false);
          onStart();
        }}
      />
    </View>
  );
}

/** One numbered step: words on the left, its doodle on the right. */
function Panel({
  n,
  title,
  body,
  art,
  tinted = false,
}: {
  n: number;
  title: string;
  body: string;
  art: React.ReactNode;
  tinted?: boolean;
}) {
  return (
    <View style={[styles.panel, tinted && styles.panelTinted]}>
      <View style={styles.panelText}>
        <Text style={styles.panelNum}>{n}</Text>
        <Text style={styles.panelTitle}>{title}</Text>
        <Text style={styles.panelBody}>{body}</Text>
      </View>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {art}
      </View>
    </View>
  );
}

const STEPS = [
  {
    title: "Save without leaving the scroll",
    body: "Share a post to Intent. It saves in one tap and drops you back where you were.",
  },
  {
    title: "Every save gets 7 days",
    body: "It goes from fresh, to dripping, to its last day. Untouched saves go to Let go when time's up.",
  },
  {
    title: "Decide what it's worth",
    body: "Did it, plan it with a date, distill the one thing you learned, or let it go. Your Mirror shows the month honestly.",
  },
];

function HowItWorks({
  visible,
  onClose,
  onStart,
}: {
  visible: boolean;
  onClose: () => void;
  onStart: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel="Close" />
      <View style={styles.sheet}>
        <View style={styles.sheetHead}>
          <Ember pose="peek" size={56} />
          <Text style={styles.sheetTitle}>How it works</Text>
        </View>
        {STEPS.map((step, i) => (
          <View key={step.title} style={styles.step}>
            <Text style={styles.stepNum}>{i + 1}</Text>
            <View style={styles.stepBody}>
              <Text style={styles.stepTitle}>{step.title}</Text>
              <Text style={styles.stepText}>{step.body}</Text>
            </View>
          </View>
        ))}
        <Pressable style={[styles.solidBtn, styles.sheetBtn]} onPress={onStart}>
          <Text style={styles.solidText}>Start doing</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

const INK = colors.ink;
const LINE = {
  fill: "none",
  stroke: INK,
  strokeWidth: 2.4,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

/** A phone flings a post into the Intent tray. */
function SaveArt() {
  return (
    <Svg width={132} height={110} viewBox="0 0 132 110">
      <G {...LINE} strokeWidth={2.6}>
        <G transform="rotate(-8 30 52)">
          <Rect x={8} y={10} width={44} height={84} rx={10} fill={colors.bg} />
          <Rect x={14} y={20} width={32} height={36} rx={4} fill={colors.peach} strokeWidth={2} />
          <Path d="M14 66 L40 66 M14 74 L32 74" strokeWidth={2} />
        </G>
        <Path d="M52 34 C 72 12, 96 16, 102 44" strokeDasharray="2 7" />
        <Path d="M95 40 L102 46 L106 37" strokeWidth={2.4} />
        <Path d="M76 58 L128 58 L122 100 L82 100 Z" fill={colors.highlight} />
        <Path d="M76 58 L84 48 L120 48 L128 58" fill={colors.bg} />
      </G>
      <SvgText x={102} y={86} textAnchor="middle" fontFamily={scriptFont} fontSize={13} fill={INK}>
        intent
      </SvgText>
    </Svg>
  );
}

/** Day 1 crisp, day 4 melting, day 7 crumpled into the Let go bin. */
function MeltArt() {
  return (
    <Svg width={132} height={112} viewBox="0 0 132 112">
      <G {...LINE}>
        <Rect x={4} y={26} width={30} height={38} rx={5} fill={colors.bg} />
        <Rect x={8} y={30} width={22} height={14} rx={2} fill={colors.peach} strokeWidth={1.8} />
        <Path d="M9 50 L29 50 M9 56 L23 56" strokeWidth={1.8} />

        <Path
          d="M46 31 Q46 26 51 26 L71 26 Q76 26 76 31 L76 56 Q73 58 72 64 Q71 70 68 64 Q66 58 62 60 Q59 62 58 72 Q57 79 55 72 Q53 62 50 60 Q47 58 46 56 Z"
          fill={colors.bg}
        />
        <Rect x={50} y={30} width={22} height={13} rx={2} fill={colors.peach} strokeWidth={1.8} />
        <Path d="M51 49 L69 49" strokeWidth={1.8} />
        <Path d="M57 82 Q55 86 57 88 Q59 86 57 82 Z" fill={INK} strokeWidth={1.4} />

        <Path d="M102 26 L106 19 L113 21 L118 17 L121 25 L118 33 L110 36 L104 33 Z" fill={colors.bg} />
        <Path d="M106 23 L111 27 L117 23 M108 31 L111 27" strokeWidth={1.6} />
        <Path d="M111 39 L111 45" strokeDasharray="2 3" strokeWidth={1.8} />
        <Path d="M88 52 L128 52" />
        <Path d="M102 52 L102 48 L118 48 L118 52" />
        <Path d="M92 56 L96 92 L122 92 L126 56 Z" fill={colors.surface} />
        <Path d="M4 100 L128 100" strokeWidth={2} />
      </G>
      <SvgText x={109} y={79} textAnchor="middle" fontFamily={scriptFont} fontSize={11} fill={INK}>
        let go
      </SvgText>
      <SvgText x={19} y={111} textAnchor="middle" fontFamily={scriptFont} fontSize={12} fill={INK}>
        day 1
      </SvgText>
      <SvgText x={61} y={111} textAnchor="middle" fontFamily={scriptFont} fontSize={12} fill={INK}>
        day 4
      </SvgText>
      <SvgText x={109} y={111} textAnchor="middle" fontFamily={scriptFont} fontSize={12} fill={INK}>
        day 7
      </SvgText>
    </Svg>
  );
}

/** One post jumps into the Kept jar; the other drops into Let go. */
function KeepArt() {
  return (
    <Svg width={132} height={110} viewBox="0 0 132 110">
      <G {...LINE}>
        <Rect x={6} y={38} width={30} height={36} rx={5} fill={colors.bg} />
        <Path d="M11 46 L31 46 M11 54 L25 54" strokeWidth={2} />
        <Path d="M38 48 C 54 30, 64 22, 80 20" />
        <Path d="M72 15 L81 20 L73 27" />
        <Path
          d="M90 6 L90 12 Q84 15 84 22 L84 50 Q84 58 92 58 L118 58 Q126 58 126 50 L126 22 Q126 15 120 12 L120 6 Z"
          fill={colors.bg}
        />
        <Rect x={92} y={28} width={26} height={9} rx={4.5} fill={colors.highlight} strokeWidth={1.8} />
        <Rect x={92} y={41} width={20} height={9} rx={4.5} fill={colors.bg} strokeWidth={1.8} />
        <Path d="M38 66 C 56 80, 66 84, 82 84" strokeDasharray="2 6" />
        <Path d="M88 72 L126 72" />
        <Path d="M101 72 L101 68 L113 68 L113 72" />
        <Path d="M91 76 L94 104 L120 104 L123 76 Z" fill={colors.surface} />
      </G>
      <SvgText x={105} y={22} textAnchor="middle" fontFamily={scriptFont} fontSize={12} fill={INK}>
        KEPT
      </SvgText>
      <SvgText x={107} y={94} textAnchor="middle" fontFamily={scriptFont} fontSize={11} fill={INK}>
        let go
      </SvgText>
    </Svg>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  scroll: { paddingHorizontal: 20, paddingTop: 26, paddingBottom: 12, gap: 12 },
  header: { marginBottom: 4 },
  wordmark: { fontFamily: displayFont, fontSize: 34, lineHeight: 38, color: colors.ink },
  wordmarkDot: { fontFamily: displayFont, color: colors.orange },
  tagline: { marginTop: 2, fontFamily: scriptFont, fontSize: 24, lineHeight: 28, color: colors.ink },
  panel: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 22,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  panelTinted: { backgroundColor: colors.surface },
  panelText: { flex: 1, minWidth: 0 },
  panelNum: { fontFamily: scriptFont, fontSize: 28, lineHeight: 30, color: colors.orange },
  panelTitle: { marginTop: 2, fontSize: 18, fontWeight: "800", letterSpacing: -0.3, color: colors.ink },
  panelBody: { marginTop: 3, fontSize: 14, lineHeight: 19, color: colors.muted },
  buttons: { flexDirection: "row", gap: 12, paddingHorizontal: 20, paddingTop: 8, paddingBottom: 26 },
  ghostBtn: {
    flex: 1,
    minHeight: 54,
    borderWidth: 1.5,
    borderColor: colors.ink,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  ghostText: { fontSize: 16, fontWeight: "600", color: colors.ink },
  solidBtn: {
    flex: 1,
    minHeight: 54,
    borderRadius: 999,
    backgroundColor: colors.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  solidText: { fontSize: 16, fontWeight: "700", color: "#FFFFFF" },
  scrim: { flex: 1, backgroundColor: "rgba(27, 42, 74,0.35)" },
  sheet: {
    paddingHorizontal: 22,
    paddingTop: 18,
    paddingBottom: 30,
    backgroundColor: colors.bg,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1.5,
    borderColor: colors.line,
  },
  sheetHead: { flexDirection: "row", alignItems: "flex-end", gap: 10, marginBottom: 8 },
  sheetTitle: {
    fontSize: 30,
    lineHeight: 34,
    fontWeight: "800",
    letterSpacing: -1,
    color: colors.ink,
    paddingBottom: 6,
  },
  step: { flexDirection: "row", gap: 14, paddingVertical: 12 },
  stepNum: { fontFamily: scriptFont, fontSize: 30, lineHeight: 32, color: colors.orangeDeep, width: 22 },
  stepBody: { flex: 1 },
  stepTitle: { fontSize: 17, fontWeight: "700", color: colors.ink },
  stepText: { marginTop: 2, fontSize: 15, lineHeight: 21, fontWeight: "400", color: colors.inkSoft },
  sheetBtn: { flex: 0, marginTop: 14 },
});
