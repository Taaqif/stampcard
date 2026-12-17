import { useColorScheme } from "react-native";

/** Brand palette (same as the web app and the logo). */
export const BRAND = { charcoal: "#0F1115", coral: "#F27655", light: "#F5F5F5" } as const;

/** Neutral UI palette, matching the web app's shadcn "neutral" theme. */
const light = {
  scheme: "light" as "light" | "dark",
  bg: "#fafafa",
  surface: "#ffffff",
  text: "#0a0a0a",
  muted: "#737373",
  subtle: "#f5f5f5",
  border: "#e5e5e5",
  primary: "#171717",
  primaryText: "#fafafa",
  danger: "#dc2626",
  tileRing: "rgba(0,0,0,0.04)",
};

const dark: typeof light = {
  scheme: "dark",
  // The web's dark page: its #0a0a0a background with the shell's muted/50 tint over it.
  bg: "#181818",
  surface: "#1f1f1f",
  text: "#fafafa",
  muted: "#a1a1a1",
  subtle: "#2a2a2a",
  border: "rgba(255,255,255,0.1)",
  primary: "#e5e5e5",
  primaryText: "#171717",
  danger: "#f87171",
  tileRing: "rgba(255,255,255,0.1)",
};

export type Theme = typeof light;

export function useTheme(): Theme {
  return useColorScheme() === "dark" ? dark : light;
}

/** Geist weights, by PostScript name (embedded at build time by expo-font; same name on Android and iOS). */
export const FONT = {
  regular: "Geist-Regular",
  medium: "Geist-Medium",
  semibold: "Geist-SemiBold",
  bold: "Geist-Bold",
  extrabold: "Geist-ExtraBold",
  black: "Geist-Black",
  mono: "GeistMono-Medium",
  monoBold: "GeistMono-Bold",
} as const;

/** Rounded radii used across the app (web: rounded-2xl tiles, rounded-[2rem] sheets). */
export const RADIUS = { tile: 18, sheet: 32, pill: 999, field: 16 } as const;
