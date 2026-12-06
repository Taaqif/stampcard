import DateTimePicker from "@react-native-community/datetimepicker";
import {
  BARCODE_FORMATS,
  BARCODE_LABELS,
  CARD_COLORS,
  FIELD_PRESETS,
  colorFor,
  formatDay,
  guessBarcodeFormat,
  parseDate,
  readableOn,
  toIsoDate,
  type BarcodeFormat,
  type CardField,
  type CardInput,
} from "@stampcard/shared";
import * as ImagePicker from "expo-image-picker";
import { router, useFocusEffect } from "expo-router";
import { CalendarClock, Check, Eye, EyeOff, ImagePlus, Plus, ScanLine, Star, Trash2, X } from "lucide-react-native";
import { useCallback, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Switch, View } from "react-native";
import Animated, { FadeIn, FadeOut, LinearTransition } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { takeScan } from "@/lib/scan";
import { RADIUS, useTheme } from "@/lib/theme";
import { Barcode } from "./barcode";
import { Button, Chip, CircleButton, hexA } from "./buttons";
import { CardLogo } from "./card-logo";
import { Field, Input } from "./form";
import { T } from "./text";

export type FormValues = CardInput & { logo: { uri: string } | null };

/** Add / edit a card. Live preview at the top in the card's own colour, like the open card. */
export function CardForm({
  title,
  initial,
  onSave,
  onDelete,
  startWithScan,
}: {
  title: string;
  initial?: Partial<FormValues>;
  onSave: (v: FormValues) => void;
  onDelete?: () => void;
  startWithScan?: boolean;
}) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [name, setName] = useState(initial?.name ?? "");
  const [number, setNumber] = useState(initial?.number ?? "");
  // null = no barcode; "auto" = follow what the number looks like.
  const [format, setFormat] = useState<BarcodeFormat | null | "auto">(initial ? (initial.barcodeFormat ?? null) : "auto");
  const [color, setColor] = useState(initial?.color ?? "");
  const [hexText, setHexText] = useState(initial?.color ?? "");
  const [logo, setLogo] = useState<{ uri: string } | null>(initial?.logo ?? null);
  const [expiresOn, setExpiresOn] = useState<string | null>(initial?.expiresOn ?? null);
  const [fields, setFields] = useState<CardField[]>(initial?.fields ?? []);
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [website, setWebsite] = useState(initial?.website ?? "");
  const [favorite, setFavorite] = useState(initial?.favorite ?? false);
  const [picking, setPicking] = useState(false);
  const [scanned, setScanned] = useState(startWithScan ?? false);
  const [error, setError] = useState<string | null>(null);

  const effectiveFormat: BarcodeFormat | null = format === "auto" ? (number.trim() ? guessBarcodeFormat(number) : "CODE_128") : format;
  const cardColor = color || (name.trim() ? colorFor(name.trim()) : "#171717");
  const fg = readableOn(cardColor);

  // Coming back from the scanner: take what it read.
  useFocusEffect(
    useCallback(() => {
      if (scanned) {
        setScanned(false);
        router.push("/scan");
        return;
      }
      const r = takeScan();
      if (r) {
        setNumber(r.value);
        setFormat(r.format ?? "auto");
      }
    }, [scanned]),
  );

  const pickLogo = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.8 });
    if (!res.canceled && res.assets[0]) setLogo({ uri: res.assets[0].uri });
  };

  const save = () => {
    if (!name.trim()) return setError("Give the card a name.");
    if (!number.trim()) return setError("Add the card number (scan it or type it).");
    onSave({
      name: name.trim(),
      number: number.trim(),
      barcodeFormat: effectiveFormat,
      color: cardColor,
      notes,
      website: website.trim(),
      expiresOn,
      fields: fields.filter((f) => f.label.trim()).map((f) => ({ ...f, label: f.label.trim(), value: f.value.trim() })),
      favorite,
      sharedWithHousehold: initial?.sharedWithHousehold ?? false,
      logo,
    });
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}>
        {/* Live preview in the card's colour. */}
        <Animated.View layout={LinearTransition} style={{ backgroundColor: cardColor, paddingTop: insets.top + 12, paddingHorizontal: 16, paddingBottom: 24 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
            <CircleButton icon={X} color={fg} label="Cancel" onPress={() => router.back()} />
            <T weight="extrabold" size={16} color={fg}>
              {title}
            </T>
            <CircleButton icon={Check} color={fg} label="Save" onPress={save} />
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
            <Pressable onPress={() => void pickLogo()} accessibilityLabel="Choose a logo">
              <CardLogo card={{ name: name || "?", color: cardColor, logoUri: logo?.uri ?? null }} size={64} />
              <View style={{ position: "absolute", right: -4, bottom: -4, width: 26, height: 26, borderRadius: 13, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" }}>
                <ImagePlus size={14} color="#171717" />
              </View>
            </Pressable>
            <T weight="black" size={30} tight color={name ? fg : hexA(fg, 0.5)} numberOfLines={2} style={{ flex: 1 }}>
              {name || "Card name"}
            </T>
          </View>
          {effectiveFormat && number.trim() !== "" && (
            <Animated.View entering={FadeIn} style={{ marginTop: 20, backgroundColor: "#fff", borderRadius: 20, padding: 16, alignItems: "center" }}>
              <Barcode format={effectiveFormat} value={number.trim()} retailText width={280} maxHeight={150} />
            </Animated.View>
          )}
        </Animated.View>

        <View style={{ padding: 16, gap: 22 }}>
          {error && (
            <Animated.View entering={FadeIn} exiting={FadeOut} style={{ backgroundColor: hexA("#dc2626", 0.12), borderRadius: 14, padding: 12 }}>
              <T weight="semibold" size={14} color={t.danger}>
                {error}
              </T>
            </Animated.View>
          )}

          <Field label="Name">
            <Input value={name} onChangeText={(v) => (setName(v), setError(null))} placeholder="e.g. Bean & Bloom Coffee" autoCapitalize="words" returnKeyType="next" />
          </Field>

          <Field
            label="Card number"
            right={
              <Pressable onPress={() => router.push("/scan")} style={{ flexDirection: "row", alignItems: "center", gap: 6 }} hitSlop={8}>
                <ScanLine size={16} color={t.text} />
                <T weight="bold" size={14}>
                  Scan
                </T>
              </Pressable>
            }
          >
            <Input value={number} onChangeText={(v) => (setNumber(v), setError(null))} placeholder="Type or scan the number" mono autoCapitalize="characters" autoCorrect={false} />
          </Field>

          <Field label="Barcode" hint={format === "auto" ? `Detected from the number: ${effectiveFormat ? BARCODE_LABELS[effectiveFormat] : "none"}.` : undefined}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
              <Chip label="Auto" active={format === "auto"} onPress={() => setFormat("auto")} />
              {BARCODE_FORMATS.map((f) => (
                <Chip key={f} label={BARCODE_LABELS[f]} active={format === f} onPress={() => setFormat(f)} />
              ))}
              <Chip label="None" active={format === null} onPress={() => setFormat(null)} />
            </ScrollView>
          </Field>

          <Field label="Colour">
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
              {CARD_COLORS.map((c) => (
                <Pressable
                  key={c}
                  onPress={() => (setColor(c), setHexText(c))}
                  accessibilityLabel={`Colour ${c}`}
                  style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: t.border }}
                >
                  {cardColor.toLowerCase() === c && <Check size={18} color={readableOn(c)} strokeWidth={3} />}
                </Pressable>
              ))}
            </View>
            <Input
              value={hexText}
              onChangeText={(v) => {
                const hex = v.startsWith("#") ? v : `#${v}`;
                setHexText(v);
                if (/^#[0-9a-f]{6}$/i.test(hex)) setColor(hex.toLowerCase());
              }}
              placeholder="Custom colour, e.g. #3949ab"
              mono
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={7}
            />
          </Field>

          {logo && (
            <Pressable onPress={() => setLogo(null)} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Trash2 size={16} color={t.danger} />
              <T weight="bold" size={14} color={t.danger}>
                Remove logo
              </T>
            </Pressable>
          )}

          <Field label="Expiry date">
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Pressable
                onPress={() => setPicking(true)}
                style={{ flex: 1, height: 50, borderRadius: RADIUS.field, borderWidth: 1, borderColor: t.border, backgroundColor: t.surface, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16 }}
              >
                <CalendarClock size={18} color={t.muted} />
                <T size={16} color={expiresOn ? t.text : t.muted}>
                  {expiresOn ? formatDay(expiresOn) : "No expiry"}
                </T>
              </Pressable>
              {expiresOn && <CircleButton icon={X} color={t.text} label="Clear expiry" onPress={() => setExpiresOn(null)} size={50} />}
            </View>
            {picking && (
              <DateTimePicker
                value={expiresOn ? parseDate(expiresOn) : new Date()}
                mode="date"
                onChange={(e, d) => {
                  setPicking(Platform.OS === "ios");
                  if (e.type === "set" && d) setExpiresOn(toIsoDate(d));
                }}
              />
            )}
          </Field>

          <Field label="Details" hint="Points, PIN, member number… Secret ones stay hidden until you tap them.">
            {fields.map((f, i) => (
              <Animated.View key={i} entering={FadeIn} layout={LinearTransition} style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                <Input value={f.label} onChangeText={(v) => setFields(fields.map((x, j) => (j === i ? { ...x, label: v } : x)))} placeholder="Label" style={{ flex: 1 }} />
                <Input
                  value={f.value}
                  onChangeText={(v) => setFields(fields.map((x, j) => (j === i ? { ...x, value: v } : x)))}
                  placeholder="Value"
                  secureTextEntry={f.secret}
                  style={{ flex: 1.3 }}
                />
                <Pressable onPress={() => setFields(fields.map((x, j) => (j === i ? { ...x, secret: !x.secret } : x)))} hitSlop={6} accessibilityLabel={f.secret ? "Make visible" : "Make secret"}>
                  {f.secret ? <EyeOff size={20} color={t.muted} /> : <Eye size={20} color={t.muted} />}
                </Pressable>
                <Pressable onPress={() => setFields(fields.filter((_, j) => j !== i))} hitSlop={6} accessibilityLabel="Remove detail">
                  <X size={20} color={t.muted} />
                </Pressable>
              </Animated.View>
            ))}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
              {FIELD_PRESETS.filter((p) => !fields.some((f) => f.label === p.label)).map((p) => (
                <Chip key={p.label} label={p.label} icon={Plus} onPress={() => setFields([...fields, { label: p.label, value: "", secret: !!p.secret }])} />
              ))}
              <Chip label="Other" icon={Plus} onPress={() => setFields([...fields, { label: "", value: "", secret: false }])} />
            </ScrollView>
          </Field>

          <Field label="Website" hint="Shown as a link on the card.">
            <Input value={website} onChangeText={setWebsite} placeholder="example.com" autoCapitalize="none" keyboardType="url" autoCorrect={false} />
          </Field>

          <Field label="Notes">
            <Input value={notes} onChangeText={setNotes} placeholder="Anything else" multiline style={{ minHeight: 100, textAlignVertical: "top" }} />
          </Field>

          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Star size={20} color={t.text} />
              <T weight="bold" size={16}>
                Favourite
              </T>
            </View>
            <Switch value={favorite} onValueChange={setFavorite} />
          </View>

          <Button title="Save card" icon={Check} onPress={save} />
          {onDelete && <Button title="Delete card" icon={Trash2} variant="ghost" onPress={onDelete} style={{ marginTop: -8 }} />}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
