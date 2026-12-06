import { forwardRef } from "react";
import { TextInput, View, type TextInputProps } from "react-native";
import { FONT, RADIUS, useTheme } from "@/lib/theme";
import { T } from "./text";

export const Input = forwardRef<React.ComponentRef<typeof TextInput>, TextInputProps & { mono?: boolean }>(function Input(
  { style, mono, ...props },
  ref,
) {
  const t = useTheme();
  return (
    <TextInput
      ref={ref}
      placeholderTextColor={t.muted}
      {...props}
      style={[
        {
          minHeight: 50,
          borderRadius: RADIUS.field,
          backgroundColor: t.surface,
          borderWidth: 1,
          borderColor: t.border,
          paddingHorizontal: 16,
          paddingVertical: 12,
          fontFamily: mono ? FONT.mono : FONT.regular,
          fontSize: 16,
          color: t.text,
        },
        style,
      ]}
    />
  );
});

export function Field({ label, hint, children, right }: { label: string; hint?: string; children: React.ReactNode; right?: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <T weight="bold" size={14}>
          {label}
        </T>
        {right}
      </View>
      {children}
      {hint && (
        <T size={13} color={t.muted}>
          {hint}
        </T>
      )}
    </View>
  );
}
