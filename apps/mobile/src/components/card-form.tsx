import { can } from "@/lib/settings";
import { CategoryPicker } from "@/components/category-picker";
import { ColorPicker } from "@/components/color-picker";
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
  cardForeground,
  mergeColors,
  similarColor,
  type TextColor,
  toIsoDate,
  type BarcodeFormat,
  type CardField,
  type CardInput,
  guessLogoShape,
  LOGO_SHAPE_LABELS,
  RECT_RATIO,
  resolveLogoShape,
  type LogoShape,
} from "@stampcard/shared";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import { router, useFocusEffect } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { Archive, CalendarClock, Check, ClipboardPaste, ChevronDown, Crop, Palette, Pipette, Eye, EyeOff, Globe, ImagePlus, Plus, ScanLine, Sparkles, Star, Trash2, X } from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Switch, TextInput, View } from "react-native";
import Animated, { FadeIn, FadeOut, interpolate, LinearTransition, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { clipboardHasImage, type LogoCandidate, logoFromClipboard, logoFromUrl, lookupLogos, shrinkLogo } from "@/lib/logo-lookup";
import { logoColors as readLogoColors } from "@/lib/logo-color";
import { fieldIcon } from "@/lib/field-icons";
import { takeScan } from "@/lib/scan";
import { FONT, RADIUS, useTheme } from "@/lib/theme";
import { Image } from "expo-image";
import { Barcode } from "./barcode";
import { Button, Chip, CircleButton, hexA } from "./buttons";
import { CardLogo, knownLogoRatio } from "./card-logo";
import { Field, Input } from "./form";
import { LogoCropper } from "./logo-cropper";
import { BarLogo, PinnedBar, useBarHeight } from "./pinned-bar";
import { T } from "./text";

// Archiving is its own action (the card screen), never part of saving the form.
export type FormValues = Omit<CardInput, "archived"> & { logo: { uri: string } | null };

/** Add / edit a card. Live preview at the top in the card's own colour, like the open card. */
export function CardForm({
  title,
  initial,
  onSave,
  onDelete,
  onArchive,
  startWithScan,
}: {
  title: string;
  initial?: Partial<FormValues>;
  onSave: (v: FormValues) => void;
  onDelete?: () => void;
  /** Put the card away instead of deleting it (shown when the card can be archived). */
  onArchive?: () => void;
  startWithScan?: boolean;
}) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [name, setName] = useState(initial?.name ?? "");
  const [number, setNumber] = useState(initial?.number ?? "");
  // null = no barcode; "auto" = follow what the number looks like.
  const [format, setFormat] = useState<BarcodeFormat | null | "auto">(initial ? (initial.barcodeFormat ?? null) : "auto");
  const [color, setColor] = useState(initial?.color ?? "");
  /** Where the colour came from. A new card gets one from its name once (on blur), never while typing. */
  const [colorSource, setColorSource] = useState<"default" | "auto" | "brand" | "user">(initial?.color ? "user" : "default");
  // Read after awaits (logo colour detection), where the state captured by a closure may be stale.
  const colorSourceRef = useRef(colorSource);
  colorSourceRef.current = colorSource;
  const [hexText, setHexText] = useState(initial?.color ?? "");
  /** Colours found on the merchant's website, offered as extra swatches. */
  const [logoColors, setLogoColors] = useState<string[]>(initial?.logoColors ?? []);
  /** Text on the card: auto (black or white for contrast), or the user's pick. */
  const [textColor, setTextColor] = useState<TextColor>(initial?.textColor ?? "auto");
  /** The custom colour field, open after tapping the last swatch (or when the colour is a custom one). */
  const [customOpen, setCustomOpen] = useState(false);
  /** The colour picker, opened from the button beside the hex field. */
  const [pickerOpen, setPickerOpen] = useState(false);
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupNote, setLookupNote] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<LogoCandidate[]>([]);
  const [logoUrl, setLogoUrl] = useState("");
  const [fetchingUrl, setFetchingUrl] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [logo, setLogo] = useState<{ uri: string } | null>(initial?.logo ?? null);
  /** The logo being cropped (the cropper is open while set). */
  const [cropping, setCropping] = useState<string | null>(null);
  /** How the logo is framed: "auto" until the user picks one (the best guess is shown pre-selected). */
  const [logoShape, setLogoShape] = useState<LogoShape>(initial?.logoShape ?? "auto");
  const [logoRatio, setLogoRatio] = useState<number | undefined>(() => knownLogoRatio(initial?.logo?.uri));
  const [expiresOn, setExpiresOn] = useState<string | null>(initial?.expiresOn ?? null);
  const [fields, setFields] = useState<CardField[]>(initial?.fields ?? []);
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [website, setWebsite] = useState(initial?.website ?? "");
  const [favorite, setFavorite] = useState(initial?.favorite ?? false);
  const [category, setCategory] = useState<string | null>(initial?.category ?? null);
  const [picking, setPicking] = useState(false);
  const [scanned, setScanned] = useState(startWithScan ?? false);
  const nameRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const nameNow = useRef(name);
  nameNow.current = name;
  // A new card starts on its name, keyboard up. (Not when the scanner opens first: it is focused after the scan.)
  // A beat after mount: Android drops focus requested while the screen is still sliding in.
  useEffect(() => {
    if (initial || startWithScan) return;
    const id = setTimeout(() => nameRef.current?.focus(), 350);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [error, setError] = useState<string | null>(null);

  const effectiveFormat: BarcodeFormat | null = format === "auto" ? (number.trim() ? guessBarcodeFormat(number) : "CODE_128") : format;
  const cardColor = color || "#171717";
  const fg = cardForeground(cardColor, textColor);
  /** One row of colours: the logo's, or (no logo) the presets. */
  const brand = logoColors.slice(0, 5);
  /** Up to 5 suggested colours, none a near-copy of the logo's. */
  const suggested = CARD_COLORS.filter((c) => !brand.some((b) => similarColor(b, c))).slice(0, 5);
  const swatches = [...brand, ...suggested];
  /** The card's colour isn't one of the swatches: it was picked by hand. */
  const custom = !!color && !swatches.includes(color.toLowerCase());
  // Same layout as the card: actions pinned at the top, the coloured preview held nearly still under them, and the
  // form coming up over it as a sheet that tucks in under the bar.
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
  });
  const barH = useBarHeight();
  const [previewH, setPreviewH] = useState(320);
  const collapse = Math.max(0, previewH - RADIUS.sheet - barH);
  const parallax = useAnimatedStyle(() => ({
    // Moves at a third of the scroll: it stays put under the sheet rather than sliding off with it.
    transform: [{ translateY: Math.max(0, scrollY.value) * 0.66 }],
    opacity: interpolate(scrollY.value, [0, collapse], [1, 0.4], "clamp"),
  }));
  // The bar's logo: as wide as its shape draws it.
  const barLogoW = logo && resolveLogoShape(logoShape, logoRatio) === "rect" ? 30 * RECT_RATIO : 30;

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
        // The number is the hard part: after a scan, the name is the next thing a new card needs.
        if (!nameNow.current.trim()) setTimeout(() => nameRef.current?.focus(), 400);
      }
    }, [scanned]),
  );

  const pickLogo = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.9 });
    if (!res.canceled && res.assets[0]) await applyLogo(await shrinkLogo(res.assets[0].uri));
  };

  const pickColor = (c: string) => {
    setColor(c);
    setHexText(c);
    setColorSource("user");
  };

  /** Pick a colour once, after the name is entered — never on every keystroke. */
  const autoColor = () => {
    if (colorSource === "default" && name.trim()) {
      const c = colorFor(name.trim());
      setColor(c);
      setHexText(c);
      setColorSource("auto");
    }
  };

  const applyHex = () => {
    const v = hexText.trim();
    const hex = (v.startsWith("#") ? v : `#${v}`).toLowerCase();
    if (/^#[0-9a-f]{6}$/.test(hex)) {
      if (hex !== color) pickColor(hex);
    } else setHexText(color);
  };

  /**
   * A new logo's colours (the site's theme colour first, then the logo's own) become the card's colour choices,
   * saved with the card; the first is applied if the colour wasn't chosen by hand.
   */
  const suggestColors = (themeColor: string | null | undefined, palette: string[]) => {
    const usable = mergeColors(5, [themeColor], palette);
    setLogoColors(usable);
    if (!usable.length) return;
    if (colorSourceRef.current === "default" || colorSourceRef.current === "auto") {
      setColor(usable[0]!);
      setHexText(usable[0]!);
      setColorSource("brand");
    }
  };

  // A card saved before logo colours were kept: read them from its logo once (saved with the card if it's saved).
  useEffect(() => {
    if (!initial?.logo?.uri || (initial.logoColors?.length ?? 0) > 0) return;
    let live = true;
    void readLogoColors(initial.logo.uri).then((c) => live && setLogoColors(mergeColors(5, c)));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Every logo change (found on the website, a link, a photo, a candidate): set it and pick up its colour. */
  const applyLogo = async (uri: string, themeColor?: string | null) => {
    setLogo({ uri });
    // A new logo gets a fresh best guess (any shape picked for the old one may not suit it).
    setLogoShape("auto");
    setLogoRatio(knownLogoRatio(uri));
    suggestColors(themeColor, await readLogoColors(uri));
  };

  /** Read the merchant's website for logos (and its brand colour). Quiet = the automatic try on blur. */
  const findLogo = async (quiet = false) => {
    if (!website.trim() || lookingUp) return;
    setLookingUp(true);
    setLookupNote(null);
    try {
      const r = await lookupLogos(website);
      setCandidates(r.candidates);
      await applyLogo(r.candidates[0]!.uri, r.themeColor);
    } catch (e) {
      if (!quiet) setLookupNote(e instanceof Error ? e.message : "Couldn't find a logo.");
    } finally {
      setLookingUp(false);
    }
  };

  // A copied image waiting on the clipboard: offered next to the link box (checked when the box is focused or the
  // form opens; looking doesn't read it or show the system's paste notice).
  const [copiedImage, setCopiedImage] = useState(false);
  const checkClipboard = () => void clipboardHasImage().then(setCopiedImage);
  useEffect(checkClipboard, []);
  const useCopiedImage = async () => {
    setFetchingUrl(true);
    setLookupNote(null);
    try {
      await applyLogo(await shrinkLogo(await logoFromClipboard()));
      setCopiedImage(false);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) {
      setLookupNote(e instanceof Error ? e.message : "Couldn't use the copied image.");
    } finally {
      setFetchingUrl(false);
    }
  };

  const useLogoUrl = async () => {
    if (!logoUrl.trim() || fetchingUrl) return;
    setFetchingUrl(true);
    setLookupNote(null);
    try {
      await applyLogo(await logoFromUrl(logoUrl));
      setLogoUrl("");
    } catch (e) {
      setLookupNote(e instanceof Error ? e.message : "Couldn't download that image.");
    } finally {
      setFetchingUrl(false);
    }
  };

  const save = () => {
    if (!name.trim()) return setError("Give the card a name.");
    if (!number.trim()) return setError("Add the card number (scan it or type it).");
    onSave({
      name: name.trim(),
      number: number.trim(),
      barcodeFormat: effectiveFormat,
      // Saved before the name field ever lost focus: still give it the name's colour, not the placeholder grey.
      color: color || colorFor(name.trim()),
      notes,
      website: website.trim(),
      expiresOn,
      fields: fields.filter((f) => f.label.trim()).map((f) => ({ ...f, label: f.label.trim(), value: f.value.trim() })),
      logoShape,
      logoColors,
      textColor,
      favorite,
      category,
      sharedWithHousehold: initial?.sharedWithHousehold ?? false,
      logo,
    });
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: cardColor }} behavior="padding">
      <StatusBar style={fg === "#ffffff" ? "light" : "dark"} />
      <Animated.ScrollView
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
        onScroll={onScroll}
        showsVerticalScrollIndicator={false}
        style={{ flex: 1 }}
        contentContainerStyle={{ flexGrow: 1 }}
      >
        {/* Live preview in the card's colour. */}
        <Animated.View
          onLayout={(e) => setPreviewH(Math.round(e.nativeEvent.layout.height))}
          style={[{ paddingTop: barH + 10, paddingHorizontal: 16, paddingBottom: 24 + RADIUS.sheet }, parallax]}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
            <Pressable onPress={() => void pickLogo()} accessibilityLabel="Choose a logo">
              <CardLogo card={{ name: name || "?", color: cardColor, textColor, logoUri: logo?.uri ?? null, logoShape }} size={64} onRatio={setLogoRatio} />
              <View style={{ position: "absolute", right: -4, bottom: -4, width: 26, height: 26, borderRadius: 13, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" }}>
                <ImagePlus size={14} color="#171717" />
              </View>
            </Pressable>
            <TextInput
              ref={nameRef}
              value={name}
              onChangeText={(v) => (setName(v), setError(null))}
              onEndEditing={autoColor}
              placeholder="Card name"
              placeholderTextColor={hexA(fg, 0.5)}
              selectionColor={fg}
              accessibilityLabel="Card name"
              autoCapitalize="words"
              multiline
              blurOnSubmit
              returnKeyType="done"
              maxLength={120}
              style={{ flex: 1, fontFamily: FONT.black, fontSize: 30, letterSpacing: -1.2, color: fg, padding: 0 }}
            />
          </View>
          {effectiveFormat && number.trim() !== "" && (
            <Animated.View entering={FadeIn} style={{ marginTop: 20, backgroundColor: "#fff", borderRadius: 20, padding: 16, alignItems: "center" }}>
              <Barcode format={effectiveFormat} value={number.trim()} width={280} maxHeight={150} />
              <T weight="monoBold" size={18} color="#0a0a0a" style={{ marginTop: 12, letterSpacing: 1.5, textAlign: "center" }}>
                {number.trim()}
              </T>
            </Animated.View>
          )}
        </Animated.View>

        <Animated.View
          layout={LinearTransition}
          style={{ flexGrow: 1, marginTop: -RADIUS.sheet, backgroundColor: t.bg, borderTopLeftRadius: RADIUS.sheet, borderTopRightRadius: RADIUS.sheet, paddingTop: 8, paddingBottom: insets.bottom + 40 }}
        >
          <View style={{ padding: 16, gap: 22 }}>
            {error && (
              <Animated.View entering={FadeIn} exiting={FadeOut} style={{ backgroundColor: hexA("#dc2626", 0.12), borderRadius: 14, padding: 12 }}>
                <T weight="semibold" size={14} color={t.danger}>
                  {error}
                </T>
              </Animated.View>
            )}

            <Field
              label="Card number"
              hint={number.trim() ? `${effectiveFormat ? BARCODE_LABELS[effectiveFormat] : "No barcode"}${format === "auto" ? " · detected from the number" : ""} — change under Advanced` : undefined}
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

            <Field label="Website" hint="Optional. Finds the logo and brand colour on the site; shown as a link on the card.">
              <View style={{ flexDirection: "row", gap: 8 }}>
                <View style={{ flex: 1, justifyContent: "center" }}>
                  <Input
                    value={website}
                    onChangeText={(v) => (setWebsite(v), setLookupNote(null))}
                    // First time only: fill the logo automatically if there isn't one yet.
                    onEndEditing={() => !logo && void findLogo(true)}
                    placeholder="coffeeclub.com"
                    autoCapitalize="none"
                    keyboardType="url"
                    autoCorrect={false}
                    style={{ paddingLeft: 42 }}
                  />
                  <View pointerEvents="none" style={{ position: "absolute", left: 14 }}>
                    <Globe size={18} color={t.muted} />
                  </View>
                </View>
                <Pressable
                  onPress={() => void findLogo()}
                  disabled={!website.trim() || lookingUp}
                  style={{ height: 52, borderRadius: RADIUS.field, borderWidth: 1, borderColor: t.border, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", gap: 6, opacity: website.trim() ? 1 : 0.5 }}
                >
                  {lookingUp ? <ActivityIndicator size="small" color={t.text} /> : <Sparkles size={18} color={t.text} />}
                  <T weight="bold" size={14}>
                    Find logo
                  </T>
                </Pressable>
              </View>
              {lookupNote && (
                <T size={13} color={t.danger}>
                  {lookupNote}
                </T>
              )}
              {candidates.length > 0 && (
                <Animated.View entering={FadeIn} style={{ gap: 8 }}>
                  <T weight="semibold" size={12} color={t.muted}>
                    {candidates.length > 1 ? "Found on the website — tap to choose" : "Found on the website"}
                  </T>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ gap: 10, paddingHorizontal: 16, paddingTop: 8 }}>
                    {candidates.map((c, i) => {
                      const active = logo?.uri === c.uri;
                      return (
                        <Pressable
                          key={c.uri}
                          onPress={() => void applyLogo(c.uri)}
                          accessibilityLabel={`Use logo ${i + 1} (${c.width}×${c.height})`}
                          style={{ width: 80, alignItems: "center", gap: 6, padding: 8, borderRadius: 18, borderWidth: active ? 2 : 1, borderColor: active ? t.text : t.border }}
                        >
                          <View style={{ width: 56, height: 56, borderRadius: c.kind === "social" ? 10 : 28, backgroundColor: "#fff", overflow: "hidden" }}>
                            <Image source={{ uri: c.uri }} style={{ width: "100%", height: "100%" }} contentFit="contain" />
                          </View>
                          <T weight="semibold" size={11} color={t.muted}>
                            {c.width}×{c.height}
                          </T>
                          {i === 0 && (
                            <View style={{ position: "absolute", top: -8, backgroundColor: t.text, borderRadius: 99, paddingHorizontal: 6, paddingVertical: 1 }}>
                              <T weight="bold" size={10} color={t.bg}>
                                Best
                              </T>
                            </View>
                          )}
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                </Animated.View>
              )}
            </Field>

            <Field label="Logo">
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Button title={logo ? "Replace" : "Upload"} icon={ImagePlus} variant="outline" onPress={() => void pickLogo()} style={{ flex: 1 }} />
                {logo && <Button title="Crop" icon={Crop} variant="outline" onPress={() => setCropping(logo.uri)} style={{ flex: 1 }} />}
                {logo && <Button title="Remove" icon={Trash2} variant="ghost" onPress={() => (setLogo(null), setLogoColors([]))} style={{ flex: 1 }} />}
              </View>
              <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
                <View style={{ flex: 1 }}>
                  <Input
                    value={logoUrl}
                    onChangeText={setLogoUrl}
                    onSubmitEditing={() => void useLogoUrl()}
                    onFocus={checkClipboard}
                    placeholder="…or paste an image link"
                    autoCapitalize="none"
                    keyboardType="url"
                    autoCorrect={false}
                    returnKeyType="go"
                  />
                </View>
                <Pressable
                  onPress={() => void useLogoUrl()}
                  disabled={!logoUrl.trim() || fetchingUrl}
                  style={{ height: 52, borderRadius: RADIUS.field, borderWidth: 1, borderColor: t.border, paddingHorizontal: 14, justifyContent: "center", opacity: logoUrl.trim() ? 1 : 0.5 }}
                >
                  {fetchingUrl ? <ActivityIndicator size="small" color={t.text} /> : <T weight="bold" size={14}>Download</T>}
                </Pressable>
              </View>
              {copiedImage && (
                <Button title="Use the copied image" icon={ClipboardPaste} variant="outline" onPress={() => void useCopiedImage()} loading={fetchingUrl} style={{ marginTop: 8 }} />
              )}
            </Field>

            {logo && can("logoShape") && (
              <Field label="Logo shape" hint={logoShape === "auto" ? "Our best guess is selected. Tap a shape to choose it." : "Shown this way in the app, on the web and in widgets."}>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  {(["circle", "rounded", "rect"] as const).map((sh) => {
                    const guess = guessLogoShape(logoRatio);
                    const on = logoShape === sh || (logoShape === "auto" && guess === sh);
                    return (
                      <Pressable
                        key={sh}
                        onPress={() => {
                          void Haptics.selectionAsync();
                          setLogoShape(sh);
                        }}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: on }}
                        accessibilityLabel={`${LOGO_SHAPE_LABELS[sh]} logo${guess === sh ? ", best guess" : ""}`}
                        style={{
                          flex: 1,
                          alignItems: "center",
                          gap: 8,
                          paddingTop: 14,
                          paddingBottom: 10,
                          borderRadius: RADIUS.field,
                          borderWidth: on ? 2 : 1,
                          borderColor: on ? t.text : t.border,
                          backgroundColor: t.surface,
                        }}
                      >
                        <View style={{ height: 56, width: "100%", alignItems: "center", justifyContent: "center", backgroundColor: cardColor, borderRadius: 12, marginHorizontal: 10, maxWidth: "86%" }}>
                          <CardLogo card={{ name: name || "?", color: cardColor, textColor, logoUri: logo.uri }} shape={sh} size={38} />
                        </View>
                        <T weight="bold" size={13}>
                          {LOGO_SHAPE_LABELS[sh]}
                        </T>
                        {guess === sh && (
                          <View style={{ position: "absolute", top: -9, alignSelf: "center", backgroundColor: t.text, borderRadius: 99, paddingHorizontal: 8, paddingVertical: 2 }}>
                            <T weight="bold" size={10} color={t.bg}>
                              Best guess
                            </T>
                          </View>
                        )}
                      </Pressable>
                    );
                  })}
                </View>
              </Field>
            )}

            <Field label="Colour" hint={brand.length ? "The logo's colours first, then suggestions. The last swatch picks any colour." : "Add a logo to get its colours here. The last swatch picks any colour."}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ gap: 10, paddingHorizontal: 16, paddingVertical: 2 }}>
                {swatches.map((c, i) => (
                  <Pressable
                    key={c}
                    onPress={() => (pickColor(c), setCustomOpen(false))}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: color.toLowerCase() === c }}
                    accessibilityLabel={`Colour ${c}`}
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 22,
                      // A little gap between the logo's colours and the suggestions.
                      marginLeft: i > 0 && i === brand.length ? 10 : 0,
                      backgroundColor: c,
                      alignItems: "center",
                      justifyContent: "center",
                      borderWidth: color.toLowerCase() === c ? 3 : 1,
                      borderColor: color.toLowerCase() === c ? t.text : t.border,
                    }}
                  >
                    {color.toLowerCase() === c && <Check size={18} color={cardForeground(c, textColor)} strokeWidth={3} />}
                  </Pressable>
                ))}
                {/* Any colour: shows the custom one when that's what the card has. */}
                <Pressable
                  onPress={() => setCustomOpen((o) => !o)}
                  accessibilityLabel="Custom colour"
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 22,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: custom ? color : t.surface,
                    borderWidth: custom || customOpen ? 3 : 1,
                    borderColor: custom || customOpen ? t.text : t.border,
                    borderStyle: custom ? "solid" : "dashed",
                  }}
                >
                  <Pipette size={18} color={custom ? cardForeground(color, textColor) : t.text} />
                </Pressable>
              </ScrollView>
              {(customOpen || custom) && (
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <View style={{ flex: 1 }}>
                    <Input
                      value={hexText}
                      onChangeText={setHexText}
                      onEndEditing={applyHex}
                      returnKeyType="done"
                      placeholder="Any colour, e.g. #3949ab"
                      mono
                      autoCapitalize="none"
                      autoCorrect={false}
                      maxLength={7}
                    />
                  </View>
                  <Pressable
                    onPress={() => setPickerOpen((o) => !o)}
                    accessibilityRole="button"
                    accessibilityLabel={pickerOpen ? "Hide colour picker" : "Show colour picker"}
                    accessibilityState={{ expanded: pickerOpen }}
                    style={{
                      width: 52,
                      height: 52,
                      borderRadius: RADIUS.field,
                      borderWidth: pickerOpen ? 2 : 1,
                      borderColor: pickerOpen ? t.text : t.border,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Palette size={20} color={t.text} />
                  </Pressable>
                </View>
              )}
              {(customOpen || custom) && pickerOpen && <ColorPicker value={color} onChange={pickColor} />}
            </Field>

            <Field label="Text colour">
              <View style={{ flexDirection: "row", gap: 8 }}>
                {(
                  [
                    ["dark", "Black", "#0a0a0a"],
                    ["light", "White", "#ffffff"],
                  ] as const
                ).map(([value, label, ink]) => {
                  // Not chosen yet: the one that reads best on the colour is shown selected (and follows the colour).
                  const on = textColor === value || (textColor === "auto" && cardForeground(cardColor) === ink);
                  return (
                    <Pressable
                      key={value}
                      onPress={() => {
                        void Haptics.selectionAsync();
                        setTextColor(value);
                      }}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: on }}
                      accessibilityLabel={`${label} text`}
                      style={{
                        flex: 1,
                        height: 52,
                        borderRadius: RADIUS.field,
                        backgroundColor: cardColor,
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 6,
                        borderWidth: on ? 3 : 1,
                        borderColor: on ? t.text : t.border,
                      }}
                    >
                      <T weight="black" size={18} color={ink}>
                        Aa
                      </T>
                      <T weight="bold" size={13} color={ink}>
                        {label}
                      </T>
                    </Pressable>
                  );
                })}
              </View>
            </Field>

            <Field label="Expiry date">
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Pressable
                  onPress={() => setPicking(true)}
                  style={{ flex: 1, height: 52, borderRadius: RADIUS.field, borderWidth: 1, borderColor: t.border, backgroundColor: t.surface, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16 }}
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
                // Label (with its icon) and its actions on one line, the value under it at full width: the same
                // reading order as the card's details.
                <Animated.View key={i} entering={FadeIn} layout={LinearTransition} style={{ gap: 8, padding: 10, borderRadius: RADIUS.field + 4, borderWidth: 1, borderColor: t.border }}>
                  <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
                    <LabelInput value={f.label} onChangeText={(v) => setFields(fields.map((x, j) => (j === i ? { ...x, label: v } : x)))} />
                    <Pressable
                      onPress={() => setFields(fields.map((x, j) => (j === i ? { ...x, secret: !x.secret } : x)))}
                      hitSlop={6}
                      style={{ padding: 8 }}
                      accessibilityLabel={f.secret ? "Make visible" : "Make secret"}
                    >
                      {f.secret ? <EyeOff size={20} color={t.muted} /> : <Eye size={20} color={t.muted} />}
                    </Pressable>
                    <Pressable onPress={() => setFields(fields.filter((_, j) => j !== i))} hitSlop={6} style={{ padding: 8 }} accessibilityLabel="Remove detail">
                      <X size={20} color={t.muted} />
                    </Pressable>
                  </View>
                  <Input
                    value={f.value}
                    onChangeText={(v) => setFields(fields.map((x, j) => (j === i ? { ...x, value: v } : x)))}
                    placeholder={FIELD_PRESETS.find((p) => p.label === f.label)?.placeholder ?? "Value"}
                    secureTextEntry={f.secret}
                  />
                </Animated.View>
              ))}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
                {FIELD_PRESETS.filter((p) => !fields.some((f) => f.label === p.label)).map((p) => (
                  <Chip key={p.label} label={p.label} icon={fieldIcon(p.label) ?? Plus} onPress={() => setFields([...fields, { label: p.label, value: "", secret: !!p.secret }])} />
                ))}
                <Chip label="Other" icon={Plus} onPress={() => setFields([...fields, { label: "", value: "", secret: false }])} />
              </ScrollView>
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

            {can("categories") && (
              <Field label="Category">
                <CategoryPicker value={category} onChange={setCategory} />
              </Field>
            )}

            <View style={{ borderRadius: RADIUS.field, borderWidth: 1, borderColor: t.border, overflow: "hidden" }}>
              <Pressable onPress={() => setAdvanced((a) => !a)} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, height: 54 }}>
                <T weight="bold" size={16}>
                  Advanced
                </T>
                <ChevronDown size={20} color={t.muted} style={{ transform: [{ rotate: advanced ? "180deg" : "0deg" }] }} />
              </Pressable>
              {advanced && (
                <Animated.View entering={FadeIn} style={{ paddingHorizontal: 16, paddingBottom: 16 }}>
            <Field label="Barcode type" hint="Picked automatically from a scan or the number you type. Change it only if the till can't read the barcode.">
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
                <Chip label="Auto" active={format === "auto"} onPress={() => setFormat("auto")} />
                {BARCODE_FORMATS.map((f) => (
                  <Chip key={f} label={BARCODE_LABELS[f]} active={format === f} onPress={() => setFormat(f)} />
                ))}
                <Chip label="No barcode" active={format === null} onPress={() => setFormat(null)} />
              </ScrollView>
            </Field>

                </Animated.View>
              )}
            </View>

            <Button title="Save card" icon={Check} onPress={save} />
            {onArchive && <Button title="Archive card" icon={Archive} variant="outline" onPress={onArchive} />}
            {onDelete && <Button title="Delete card" icon={Trash2} variant="ghost" onPress={onDelete} style={{ marginTop: -8 }} />}
          </View>
        </Animated.View>
      </Animated.ScrollView>

      <PinnedBar
        y={scrollY}
        from={collapse - 28}
        to={collapse}
        bg={cardColor}
        fg={fg}
        // The card's name always in the bar; its logo grows in beside it once the preview has gone under the bar
        // (as on the card screen).
        title={name.trim() || title}
        titleAlways
        align="start"
        icon={
          <BarLogo y={scrollY} to={collapse} width={barLogoW} height={30}>
            <CardLogo card={{ name: name || "?", color: cardColor, textColor, logoUri: logo?.uri ?? null, logoShape }} size={30} />
          </BarLogo>
        }
        left={<CircleButton icon={X} color={fg} label="Cancel" onPress={() => router.back()} />}
        right={<CircleButton icon={Check} color={fg} label="Save" onPress={save} />}
      />
      <LogoCropper
        uri={cropping}
        onCancel={() => setCropping(null)}
        onDone={(uri) => {
          setCropping(null);
          // Same logo, new framing: the shape picked stays; the best guess follows the new proportions.
          setLogo({ uri });
          setLogoRatio(undefined);
        }}
      />
    </KeyboardAvoidingView>
  );
}

/** A detail's label, with its icon (PIN, Points…) when it has one. */
function LabelInput({ value, onChangeText }: { value: string; onChangeText: (v: string) => void }) {
  const t = useTheme();
  const Icon = fieldIcon(value);
  return (
    <View style={{ flex: 1, justifyContent: "center" }}>
      <Input value={value} onChangeText={onChangeText} placeholder="Label" style={Icon ? { paddingLeft: 38 } : undefined} />
      {Icon && (
        <View pointerEvents="none" style={{ position: "absolute", left: 13 }}>
          <Icon size={17} color={t.muted} />
        </View>
      )}
    </View>
  );
}
