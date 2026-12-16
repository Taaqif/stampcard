import { expiryStatus, formatDay } from "@stampcard/shared";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { Copy, Eye, EyeOff } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import type { LocalCard } from "@/lib/cards";
import { fieldIcon } from "@/lib/field-icons";
import { T } from "./text";

/** Extra details (points, PIN…) and expiry, in the card's white panel. Secret values stay masked until tapped. */
export function CardDetails({ card }: { card: LocalCard }) {
  const [shown, setShown] = useState<Record<number, boolean>>({});
  const expiry = expiryStatus(card.expiresOn);
  const fields = card.fields.filter((f) => f.value);
  if (!fields.length && !expiry) return null;
  const copy = async (v: string) => {
    await Clipboard.setStringAsync(v);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };
  return (
    <View style={{ marginTop: 28, backgroundColor: "#f5f5f5", borderRadius: 18, paddingHorizontal: 16 }}>
      {expiry && card.expiresOn && (
        <Row label="Expires" first>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <T weight="bold" size={18} color={expiry.state === "expired" ? "#dc2626" : expiry.state === "soon" ? "#c2410c" : "#0a0a0a"}>
              {expiry.state === "ok" ? formatDay(card.expiresOn) : expiry.label}
            </T>
          </View>
        </Row>
      )}
      {fields.map((f, i) => {
        const hidden = f.secret && !shown[i];
        return (
          <Row key={`${f.label}-${i}`} label={f.label} first={!expiry && i === 0}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
              <T weight="bold" size={18} color="#0a0a0a" style={{ flex: 1, letterSpacing: hidden ? 3 : 0 }} selectable={!hidden}>
                {hidden ? "••••" : f.value}
              </T>
              {f.secret && (
                <Pressable onPress={() => setShown({ ...shown, [i]: !shown[i] })} hitSlop={8} style={{ padding: 8 }} accessibilityLabel={hidden ? `Show ${f.label}` : `Hide ${f.label}`}>
                  {hidden ? <Eye size={18} color="#737373" /> : <EyeOff size={18} color="#737373" />}
                </Pressable>
              )}
              <Pressable onPress={() => void copy(f.value)} hitSlop={8} style={{ padding: 8 }} accessibilityLabel={`Copy ${f.label}`}>
                <Copy size={18} color="#737373" />
              </Pressable>
            </View>
          </Row>
        );
      })}
    </View>
  );
}

/** Icon and label on one line, the value under it (full width, so long values wrap instead of squeezing the label). */
function Row({ label, first, children, icon = true }: { label: string; first?: boolean; children: React.ReactNode; icon?: boolean }) {
  const Icon = icon ? fieldIcon(label) : undefined;
  return (
    <View style={{ paddingTop: 12, paddingBottom: 10, gap: 2, borderTopWidth: first ? 0 : 1, borderColor: "#e5e5e5" }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
        {Icon && <Icon size={15} color="#737373" strokeWidth={2.25} />}
        <T weight="medium" size={14} color="#737373">
          {label}
        </T>
      </View>
      {children}
    </View>
  );
}
