import { Text as RNText, type TextProps, type TextStyle } from "react-native";
import { FONT, useTheme } from "@/lib/theme";

type Weight = keyof typeof FONT;

/**
 * Text in Geist. Weight picks the embedded font file (custom fonts don't synthesise weights on Android).
 * Headings follow the web: black weight with tight tracking.
 */
export function T({
  weight = "regular",
  size,
  color,
  tight,
  style,
  ...props
}: TextProps & { weight?: Weight; size?: number; color?: string; tight?: boolean }) {
  const theme = useTheme();
  const s: TextStyle = {
    fontFamily: FONT[weight],
    color: color ?? theme.text,
    ...(size ? { fontSize: size, lineHeight: Math.round(size * (tight ? 1.08 : 1.35)) } : {}),
    ...(tight && size ? { letterSpacing: -size * 0.045 } : {}),
  };
  return <RNText {...props} style={[s, style]} />;
}

/** Small uppercase section heading ("FAVOURITES"), like the web's. */
export function SectionTitle({ children }: { children: React.ReactNode }) {
  const theme = useTheme();
  return (
    <T weight="extrabold" size={12} color={theme.muted} style={{ letterSpacing: 2.4, textTransform: "uppercase", marginBottom: 12, paddingHorizontal: 4 }}>
      {children}
    </T>
  );
}
