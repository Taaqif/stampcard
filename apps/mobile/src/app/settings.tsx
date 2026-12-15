import Constants from "expo-constants";
import { router } from "expo-router";
import { ArrowLeft, CircleArrowUp, Cloud, CloudOff, Download, ExternalLink, LayoutGrid, Minus, Plus, RefreshCw, Server, Smartphone, Unplug, Upload } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Alert, Linking, Platform, Pressable, ScrollView, Switch, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, Chip, CircleButton } from "@/components/buttons";
import { Field, Input } from "@/components/form";
import { StampMark } from "@/components/stamp-mark";
import { SectionTitle, T } from "@/components/text";
import { errorMessage } from "@/lib/api";
import { exportBackup, importBackup } from "@/lib/backup";
import { useCards } from "@/lib/cards";
import { updateSettings, useSettings, widgetPrefs, type WidgetPrefs } from "@/lib/settings";
import { checkServer, disconnect, pendingCount, syncNow, useSyncState } from "@/lib/sync";
import { appVersion, checkForUpdate, downloadAndInstall, installsFromGithub, useUpdateState } from "@/lib/updates";
import { RADIUS, useTheme } from "@/lib/theme";
import { refreshWidgets } from "@/widgets/refresh";

export default function Settings() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const s = useSettings();
  const sync = useSyncState();
  const cards = useCards();
  const [name, setName] = useState(s.name);
  const pending = pendingCount();
  // The server's own version, read live (nothing is shown while offline).
  const [serverVersion, setServerVersion] = useState<string | null>(null);
  const serverUrl = s.server?.url;
  useEffect(() => {
    setServerVersion(null);
    if (serverUrl) void checkServer(serverUrl).then((r) => setServerVersion(r.info.version)).catch(() => {});
  }, [serverUrl]);
  const update = useUpdateState();
  const [installing, setInstalling] = useState(false);
  const install = async () => {
    if (!update.available) return;
    setInstalling(true);
    try {
      await downloadAndInstall(update.available);
    } catch (e) {
      Alert.alert("Couldn't install the update", errorMessage(e));
    } finally {
      setInstalling(false);
    }
  };
  const w = widgetPrefs(s);
  const setWidget = (patch: Partial<WidgetPrefs>) => {
    updateSettings({ widget: { ...widgetPrefs(), ...patch } });
    refreshWidgets();
  };

  const confirmDisconnect = () => {
    const n = pendingCount();
    Alert.alert(
      "Disconnect from the server?",
      n
        ? `${n} change${n === 1 ? " hasn't" : "s haven't"} reached the server yet. They stay on this phone and go up if you connect again.`
        : "Your cards stay on this phone. Cards shared with you by others are removed.",
      [
        { text: "Cancel", style: "cancel" },
        ...(n ? [{ text: "Try syncing", onPress: () => void syncNow() }] : []),
        { text: "Disconnect", style: "destructive" as const, onPress: () => void disconnect() },
      ],
    );
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ paddingTop: insets.top + 12, paddingHorizontal: 16, paddingBottom: insets.bottom + 40, gap: 28 }}>
      <View style={{ gap: 16 }}>
        <CircleButton icon={ArrowLeft} color={t.text} label="Back" onPress={() => router.back()} />
        <T weight="black" size={40} tight>
          Settings
        </T>
      </View>

      {update.available && (
        <Panel>
          <View style={{ gap: 14 }}>
            <Row icon={CircleArrowUp} title={`Version ${update.available.version} is available`} detail={`You have ${appVersion}`} />
            {installsFromGithub && update.available.apkUrl ? (
              <Button title="Download and install" icon={Download} variant="outline" onPress={() => void install()} loading={installing} />
            ) : (
              <Button title="View the release" icon={ExternalLink} variant="outline" onPress={() => void Linking.openURL(update.available!.url)} />
            )}
            {installsFromGithub && !update.available.apkUrl && (
              <T size={13} color={t.muted}>
                The download isn't attached to the release yet. Try again in a few minutes.
              </T>
            )}
          </View>
        </Panel>
      )}

      <View>
        <SectionTitle>Sync</SectionTitle>
        <Panel>
          {s.server ? (
            <View style={{ gap: 14 }}>
              <Row icon={s.server.needsReconnect || sync.offline ? CloudOff : Cloud} title={s.server.instanceName} detail={`${s.server.user.name} · ${s.server.url.replace(/^https?:\/\//, "")}`} />
              <T size={14} color={t.muted}>
                {s.server.needsReconnect
                  ? "The server signed this phone out. Your cards are safe here — reconnect to keep syncing."
                  : sync.running
                    ? "Syncing…"
                    : sync.offline
                      ? "Offline. Changes sync when you're back online."
                      : sync.lastError
                        ? sync.lastError
                        : sync.lastSyncedAt
                          ? `Up to date · ${new Date(sync.lastSyncedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}${pending ? ` · ${pending} waiting` : ""}`
                          : "Ready."}
              </T>
              {s.server.needsReconnect ? (
                <Button title="Reconnect" icon={Server} onPress={() => router.push("/connect")} />
              ) : (
                <Button title="Sync now" icon={RefreshCw} variant="outline" onPress={() => void syncNow()} loading={sync.running} />
              )}
              <Button title="Disconnect" icon={Unplug} variant="ghost" onPress={confirmDisconnect} />
            </View>
          ) : (
            <View style={{ gap: 14 }}>
              <Row icon={Smartphone} title="On this phone" detail={`${cards.length} card${cards.length === 1 ? "" : "s"}, no account needed`} />
              <T size={14} color={t.muted}>
                Everything works offline. Connect to a self-hosted Stamp Card server to share cards with your household and use them on
                the web too.
              </T>
              <Button title="Connect to a server" icon={Server} variant="outline" onPress={() => router.push("/connect")} />
            </View>
          )}
        </Panel>
      </View>

      {!s.server && (
        <View>
          <SectionTitle>Your name</SectionTitle>
          <Input value={name} onChangeText={setName} onEndEditing={() => updateSettings({ name: name.trim() })} placeholder="Shown on your avatar" autoCapitalize="words" />
        </View>
      )}

      <View>
        <SectionTitle>Wallet</SectionTitle>
        <Panel>
          <Pressable onPress={() => router.push("/view")}>
            <Row icon={LayoutGrid} title="Layout and order" detail={`${cap(s.layout)} · ${s.sort === "recent" ? "Recently used" : "A–Z"}`} />
          </Pressable>
        </Panel>
      </View>

      <View>
        <SectionTitle>Home screen widgets</SectionTitle>
        <Panel>
          <T size={14} color={t.muted}>
            {Platform.OS === "android"
              ? "Long-press your home screen → Widgets → Stamp Card. “Card” shows one card's barcode, ready to scan; “Wallet” shows your favourites — tap one to switch its barcode. Both work with no connection."
              : "Long-press your home screen → + → Stamp Card. “Card” shows one card (long-press it → Edit Widget to choose which); “Wallet” shows your favourites."}
          </T>
          {Platform.OS === "android" && (
            <Button
              title="Add the Card widget"
              variant="outline"
              style={{ marginTop: 14 }}
              onPress={() => {
                const { requestPinWidget } = require("react-native-android-widget") as typeof import("react-native-android-widget");
                void requestPinWidget({ widgetName: "Card" }).catch(() => Alert.alert("Your launcher doesn't support adding widgets from apps. Add it from the home screen instead."));
              }}
            />
          )}
        </Panel>
      </View>

      <View>
        <SectionTitle>Wallet widget</SectionTitle>
        <Panel>
          <View style={{ gap: 20 }}>
            {Platform.OS === "android" && <WidgetPreviewSlot />}
            <Field label="Border" hint="Where the card's colour goes around the barcode.">
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                <Chip label="Colour top" active={w.border === "bleed"} onPress={() => setWidget({ border: "bleed" })} />
                <Chip label="Frame" active={w.border === "frame"} onPress={() => setWidget({ border: "frame" })} />
                <Chip label="Whole widget" active={w.border === "background"} onPress={() => setWidget({ border: "background" })} />
                <Chip label="None" active={w.border === "none"} onPress={() => setWidget({ border: "none" })} />
              </View>
            </Field>
            {(w.border === "bleed" || w.border === "frame") && (
              <Field label="Border width">
                <Stepper value={w.borderWidth} min={2} max={12} unit="dp" onChange={(v) => setWidget({ borderWidth: v })} />
              </Field>
            )}
            <Field label="Cards shown" hint={Platform.OS === "ios" ? "Listed under the barcode in the large widget. Zero leaves just the barcode." : "Listed under the barcode. Zero leaves just the barcode."}>
              <Stepper value={w.favourites} min={0} max={6} onChange={(v) => setWidget({ favourites: v })} />
            </Field>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
              <View style={{ flex: 1 }}>
                <T weight="bold" size={16}>
                  Number under the barcode
                </T>
                <T size={13} color={t.muted}>
                  Also applies to the Card widget. Not shown under QR and other square codes.
                </T>
              </View>
              <Switch value={w.showNumber} onValueChange={(v) => setWidget({ showNumber: v })} />
            </View>
            <Button title="Reset to default" variant="ghost" onPress={() => { updateSettings({ widget: {} }); refreshWidgets(); }} />
          </View>
        </Panel>
      </View>

      <View>
        <SectionTitle>Backup</SectionTitle>
        <Panel>
          <T size={14} color={t.muted} style={{ marginBottom: 14 }}>
            {s.server ? "Your server keeps a copy. You can also save a file." : "Without a server this phone holds the only copy. Save a backup file now and then."}
          </T>
          <View style={{ gap: 10 }}>
            <Button title="Export backup" icon={Upload} variant="outline" onPress={() => void exportBackup().catch((e) => Alert.alert("Export failed", errorMessage(e)))} />
            <Button
              title="Import backup"
              icon={Download}
              variant="ghost"
              onPress={() =>
                void importBackup()
                  .then((n) => n !== null && Alert.alert("Backup imported", `${n} card${n === 1 ? "" : "s"} added.`))
                  .catch((e) => Alert.alert("Import failed", errorMessage(e)))
              }
            />
          </View>
        </Panel>
      </View>

      <View style={{ alignItems: "center", gap: 8, marginTop: 8 }}>
        <StampMark size={44} color={t.text} />
        <T weight="black" size={18} tight>
          Stamp Card {Constants.expoConfig?.version}
        </T>
        {serverVersion && (
          <T size={13} color={t.muted}>
            Server {serverVersion}
          </T>
        )}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 6 }}>
          <T size={13} color={t.muted}>
            Check for updates
          </T>
          <Switch value={s.updateCheck} onValueChange={(v) => {
              updateSettings({ updateCheck: v });
              if (v) void checkForUpdate(true);
            }} />
        </View>
        {s.updateCheck && (
          <Pressable onPress={() => void checkForUpdate(true)} disabled={update.checking} hitSlop={8}>
            <T size={12} color={t.muted}>
              {update.checking ? "Checking…" : update.available ? "Check again" : update.checkedAt ? "You're up to date · check again" : "Check now"}
            </T>
          </Pressable>
        )}
        <T size={11} color={t.muted} style={{ textAlign: "center", paddingHorizontal: 24 }}>
          Looks at this project's releases on GitHub. Nothing else is sent.
        </T>
        <Pressable onPress={() => void Linking.openURL("https://github.com/Taaqif/stampcard")} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <T size={13} color={t.muted}>
            Open source (AGPL-3.0) · GitHub
          </T>
          <ExternalLink size={12} color={t.muted} />
        </Pressable>
      </View>
    </ScrollView>
  );
}

function Stepper({ value, min, max, unit, onChange }: { value: number; min: number; max: number; unit?: string; onChange: (v: number) => void }) {
  const t = useTheme();
  const btn = (Icon: typeof Plus, label: string, next: number, off: boolean) => (
    <Pressable
      onPress={() => onChange(next)}
      disabled={off}
      accessibilityLabel={label}
      style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: t.border, alignItems: "center", justifyContent: "center", opacity: off ? 0.35 : 1 }}
    >
      <Icon size={20} color={t.text} />
    </Pressable>
  );
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
      {btn(Minus, "Less", value - 1, value <= min)}
      <T weight="black" size={22} tight style={{ minWidth: 56, textAlign: "center" }}>
        {value}
        {unit ? ` ${unit}` : ""}
      </T>
      {btn(Plus, "More", value + 1, value >= max)}
    </View>
  );
}

/** Android only: the widget is drawn by the same code as the real one, which iOS (SwiftUI) doesn't share. */
function WidgetPreviewSlot() {
  const { WidgetPrefsPreview } = require("@/widgets/android/preview") as typeof import("@/widgets/android/preview");
  return <WidgetPrefsPreview />;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function Panel({ children }: { children: React.ReactNode }) {
  const t = useTheme();
  return <View style={{ backgroundColor: t.surface, borderRadius: RADIUS.sheet - 8, borderWidth: 1, borderColor: t.border, padding: 16 }}>{children}</View>;
}

function Row({ icon: Icon, title, detail }: { icon: typeof Cloud; title: string; detail?: string }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
      <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: t.subtle, alignItems: "center", justifyContent: "center" }}>
        <Icon size={20} color={t.text} />
      </View>
      <View style={{ flex: 1 }}>
        <T weight="bold" size={16}>
          {title}
        </T>
        {detail && (
          <T size={13} color={t.muted} numberOfLines={1}>
            {detail}
          </T>
        )}
      </View>
    </View>
  );
}
