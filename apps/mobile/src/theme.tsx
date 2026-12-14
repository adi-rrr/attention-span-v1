import { forwardRef } from "react";
import {
  StyleSheet,
  Text as RNText,
  TextInput as RNTextInput,
  type TextInputProps,
  type TextProps,
  type TextStyle,
} from "react-native";
import {
  InterTight_300Light,
  InterTight_400Regular,
  InterTight_500Medium,
  InterTight_600SemiBold,
  InterTight_700Bold,
  InterTight_800ExtraBold,
} from "@expo-google-fonts/inter-tight";
import { GochiHand_400Regular } from "@expo-google-fonts/gochi-hand";
import { BowlbyOne_400Regular } from "@expo-google-fonts/bowlby-one";

/**
 * "Paper & Navy" palette: white paper, navy ink and buttons, a yellow
 * highlighter for the one word that matters, and orange only where something
 * is urgent. Key names are shared with the earlier themes so every screen
 * picks the new look up.
 */
export const colors = {
  bg: "#FFFFFF",
  surface: "#F4F6FA",
  stone: "#E3E8F0",
  ink: "#1B2A4A",
  inkSoft: "#2E3D5C",
  muted: "#4A5873",
  faint: "#6B7790",
  line: "#E3E8F0",
  accent: "#1B2A4A",
  // Orange text on white: the darker shade passes contrast at small sizes.
  accentText: "#C2410C",
  accentTint: "#FFF1E8",
  chip: "#EEF1F6",
  border: "#C9D1DE",
  peach: "#FFE1CC",
  lilac: "#E3E8F0",
  orange: "#E2551A",
  orangeDeep: "#C2410C",
  ember: "#E2551A",
  cone: "#F6E82C",
  /** The yellow highlighter. */
  highlight: "#F6E82C",
  danger: "#B3261E",
  dangerTint: "#FBE3DF",
};

/**
 * Small emphasised labels (section notes, eyebrows). Paper & Navy keeps these
 * in the body face; the handwritten face is only for the welcome doodles.
 */
export const handFont = "InterTight_700Bold";

/** Handwritten doodle captions on the welcome page. */
export const scriptFont = "GochiHand_400Regular";

/** Chunky poster face for the wordmark on the welcome page. */
export const displayFont = "BowlbyOne_400Regular";

export const fontAssets = {
  InterTight_300Light,
  InterTight_400Regular,
  InterTight_500Medium,
  InterTight_600SemiBold,
  InterTight_700Bold,
  InterTight_800ExtraBold,
  GochiHand_400Regular,
  BowlbyOne_400Regular,
};

const FAMILY_BY_WEIGHT: Record<string, string> = {
  "100": "InterTight_300Light",
  "200": "InterTight_300Light",
  "300": "InterTight_300Light",
  "400": "InterTight_400Regular",
  normal: "InterTight_400Regular",
  "500": "InterTight_500Medium",
  "600": "InterTight_600SemiBold",
  "700": "InterTight_700Bold",
  bold: "InterTight_700Bold",
  "800": "InterTight_800ExtraBold",
  "900": "InterTight_800ExtraBold",
};

/** Custom fonts on Android need one family per weight, so map fontWeight → family. */
function withFont(style: TextProps["style"]): TextStyle[] {
  const flat = (StyleSheet.flatten(style) ?? {}) as TextStyle;
  if (flat.fontFamily) return [flat];
  const family = FAMILY_BY_WEIGHT[String(flat.fontWeight ?? "400")];
  return [{ ...flat, fontFamily: family, fontWeight: undefined }];
}

export function Text({ style, ...rest }: TextProps) {
  return <RNText {...rest} style={withFont(style)} />;
}

export const TextInput = forwardRef<RNTextInput, TextInputProps>(
  function TextInput({ style, placeholderTextColor, ...rest }, ref) {
    return (
      <RNTextInput
        ref={ref}
        {...rest}
        placeholderTextColor={placeholderTextColor ?? colors.faint}
        style={withFont(style)}
      />
    );
  },
);

/**
 * Cards are flat paper with a thin line, not floating shadows. Kept under the
 * old name so existing `...shadow` card styles switch over.
 */
export const shadow = {
  borderWidth: 1.5,
  borderColor: colors.line,
};
