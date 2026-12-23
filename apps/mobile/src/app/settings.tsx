import { REPO_URL } from "@stampcard/shared";
import Constants from "expo-constants";
import * as Clipboard from "expo-clipboard";
import { router } from "expo-router";
import { ArrowLeft, Bug, Image as ImageIcon, TriangleAlert, CircleArrowUp, Copy, Cloud, CloudOff, Download, ExternalLink, LayoutGrid, RefreshCw, Server, Smartphone, Unplug, Upload, Users } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Alert, Linking, Platform, Pressable, Switch, View } from "react-native";
import Animated, { useAnimatedScrollHandler, useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, CircleButton, hexA } from "@/components/buttons";
import { Input } from "@/components/form";
import { PinnedBar, useBarHeight } from "@/components/pinned-bar";
import { StampMark } from "@/components/stamp-mark";
import { SectionTitle, T } from "@/components/text";
import { errorMessage } from "@/lib/api";
import { clearCrash, type CrashLog, crashText, lastCrash } from "@/lib/crash-log";
import { exportBackup, importBackup } from "@/lib/backup";
import { useCards } from "@/lib/cards";
import { useInvites } from "@/lib/sharing";
import { serverCompatibility, updateServer, updateSettings, useSettings, widgetPrefs, type WidgetPrefs } from "@/lib/settings";
import { checkServer, disconnect, lastLogoError, logoStats, pendingCount, redownloadLogos, syncNow, useSyncState } from "@/lib/sync";
import { appVersion, checkForUpdate, type DownloadProgress, downloadAndInstall, installsFromGithub, SETTINGS_TTL, useUpdateState } from "@/lib/updates";
import { RADIUS, useTheme } from "@/lib/theme";
import { WidgetPrefsForm } from "@/widgets/prefs-form";
import { refreshWidgets } from "@/widgets/refresh";

export default function Settings() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
  });
  const barH = useBarHeight();
  const [crash, setCrash] = useState<CrashLog | null>(lastCrash);
  const [logos, setLogos] = useState(logoStats);
  const s = useSettings();
  const compat = serverCompatibility(s.server);
  const sync = useSyncState();
  const cards = useCards();
  const [name, setName] = useState(s.name);
  const pending = pendingCount();
  const invites = useInvites().data?.invites.length ?? 0;
  // The server's own version, read live (nothing is shown while offline).
  const [serverVersion, setServerVersion] = useState<string | null>(null);
  const serverUrl = s.server?.url;
  useEffect(() => {
    setServerVersion(null);
    if (serverUrl)
      void checkServer(serverUrl)
        .then((r) => {
          setServerVersion(r.info.version);
          // Keep the compatibility check current too (the home screen's dot reads it).
          updateServer({ serverVersion: r.info.version, apiLevel: r.info.apiLevel ?? 1, capabilities: r.info.capabilities });
        })
        .catch(() => {});
  }, [serverUrl]);
  const update = useUpdateState();
  // Settings shows the result: don't show one from hours ago.
  useEffect(() => void checkForUpdate(false, SETTINGS_TTL), []);
  const [installing, setInstalling] = useState(false);
  const [progress, setProgress] = useState<DownloadProgress | null>(null);
  const install = async () => {
    if (!update.available) return;
    setInstalling(true);
    try {
      await downloadAndInstall(update.available, setProgress);
    } catch (e) {
      Alert.alert("Couldn't install the update", errorMessage(e));
    } finally {
      setInstalling(false);
      setProgress(null);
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
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Animated.ScrollView style={{ flex: 1 }} onScroll={onScroll} scrollEventThrottle={16} contentContainerStyle={{ paddingTop: barH + 6, paddingHorizontal: 16, paddingBottom: insets.bottom + 40, gap: 28 }}>
        <T weight="black" size={40} tight>
          Settings
        </T>

        {update.available && (
          <Panel highlight>
            <View style={{ gap: 14 }}>
              <Row icon={CircleArrowUp} dot title={`Version ${update.available.version} is available`} detail={`You have ${appVersion}`} />
              {installsFromGithub && update.available.apkUrl && installing ? (
                <DownloadBar progress={progress} />
              ) : installsFromGithub && update.available.apkUrl ? (
                <Button title="Download and install" icon={Download} variant="ghost" onPress={() => void install()} />
              ) : (
                <Button title="View the release" icon={ExternalLink} variant="ghost" onPress={() => void Linking.openURL(update.available!.url)} />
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
          <Panel highlight={!compat.ok}>
            {s.server ? (
              <View style={{ gap: 14 }}>
                <Row
                  icon={s.server.needsReconnect || sync.offline ? CloudOff : Cloud}
                  dot={!compat.ok}
                  title={s.server.instanceName}
                  detail={`${s.server.user.name} · ${s.server.url.replace(/^https?:\/\//, "")}`}
                />
                {!compat.ok && (
                  <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
                    <TriangleAlert size={15} color={t.muted} style={{ marginTop: 2 }} />
                    <T size={13} color={t.muted} style={{ flex: 1 }}>
                      {`Your server${s.server.serverVersion ? ` (${s.server.serverVersion})` : ""} doesn't match this app (${appVersion}). Update the ${compat.update === "server" ? "server" : "app"}.`}
                    </T>
                  </View>
                )}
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

        {s.server && (
          <View>
            <SectionTitle>Sharing</SectionTitle>
            <Panel>
              <Pressable onPress={() => router.push("/households")} accessibilityRole="button">
                <Row
                  icon={Users}
                  dot={invites > 0}
                  title="Households and invitations"
                  detail={invites > 0 ? `${invites} invitation${invites === 1 ? "" : "s"} waiting` : "Share cards with the people you live with"}
                />
              </Pressable>
            </Panel>
          </View>
        )}

        {!s.server && (
          <View>
            <SectionTitle>Your name</SectionTitle>
            <Input value={name} onChangeText={setName} onEndEditing={() => updateSettings({ name: name.trim() })} placeholder="Shown on your avatar" autoCapitalize="words" />
          </View>
        )}

        <View>
          <SectionTitle>Cards</SectionTitle>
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
                ? "Long-press your home screen → Widgets → Stamp Card. “Card” shows one card's barcode, ready to scan; “Cards” lists your cards, favourites first, in the app's order — scroll and tap one to switch its barcode. Both work with no connection."
                : "Long-press your home screen → + → Stamp Card. “Card” shows one card (long-press it → Edit Widget to choose which); “Cards” lists your cards, favourites first, in the app's order."}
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
          <SectionTitle>Cards widget</SectionTitle>
          <Panel>
            <View style={{ gap: 20 }}>
              {Platform.OS === "android" && <WidgetPreviewSlot />}
              <WidgetPrefsForm
                value={w}
                onChange={setWidget}
                numberHint="Also applies to the Card widget. Not shown under QR and other square codes."
              />
              <T size={13} color={t.muted}>
                {Platform.OS === "android"
                  ? "A Cards widget can also have its own look: long-press it, then tap Settings (or the pencil)."
                  : "A Cards widget can also have its own look: long-press it, then tap Edit Widget."}
              </T>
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

        {/* Debug: the last error the app hit (its own code, or a native crash), ready to copy for a bug report. */}
        <View>
          <SectionTitle>Debug</SectionTitle>
          <Panel>
            {crash ? (
              <View style={{ gap: 12 }}>
                <Row
                  icon={Bug}
                  title={crash.message || "Unknown error"}
                  detail={`${crash.native ? "Crashed (Android)" : crash.fatal ? "Crashed" : "Error"} · ${new Date(crash.at).toLocaleString()} · ${crash.version}`}
                />
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <Button
                    title="Copy details"
                    icon={Copy}
                    variant="outline"
                    style={{ flex: 1 }}
                    onPress={() => {
                      void Clipboard.setStringAsync(crashText(crash));
                      Alert.alert("Copied", "Paste it to whoever is helping you fix it.");
                    }}
                  />
                  <Button
                    title="Clear"
                    variant="ghost"
                    style={{ flex: 1 }}
                    onPress={() => {
                      clearCrash();
                      setCrash(null);
                    }}
                  />
                </View>
              </View>
            ) : (
              <Row icon={Bug} title="No errors recorded" detail="If the app crashes, the details show up here to copy." />
            )}
            {s.server && (
              <View style={{ gap: 12, marginTop: 16, paddingTop: 16, borderTopWidth: 1, borderColor: t.border }}>
                <Row
                  icon={ImageIcon}
                  title="Logos"
                  detail={`${logos.here} on this phone${logos.missing ? ` (${logos.missing} missing)` : ""} · ${logos.server} on the server${logos.waiting ? ` · ${logos.waiting} to upload` : ""}${logos.error ? `\nLast problem: ${logos.error}` : ""}`}
                />
                <Button
                  title="Re-download logos"
                  icon={RefreshCw}
                  variant="outline"
                  loading={sync.running}
                  onPress={() =>
                    void redownloadLogos().then(() => {
                      setLogos(logoStats());
                      const st = logoStats();
                      Alert.alert("Logos", `${st.here} of ${st.cards} cards have a logo on this phone${st.missing ? `, ${st.missing} of them missing` : ""} (${st.server} on the server).`);
                    })
                  }
                />
              </View>
            )}
          </Panel>
        </View>

        <View style={{ alignItems: "center", gap: 8, marginTop: 8 }}>
          <StampMark size={44} color={t.text} />
          <Pressable onPress={() => void Linking.openURL(REPO_URL)} hitSlop={8} accessibilityRole="link" accessibilityHint="Opens Stamp Card on GitHub">
            <T weight="black" size={18} tight>
              Stamp Card {Constants.expoConfig?.version}
            </T>
          </Pressable>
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
          <Pressable onPress={() => void Linking.openURL(REPO_URL)} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <T size={13} color={t.muted}>
              Open source (AGPL-3.0) · GitHub
            </T>
            <ExternalLink size={12} color={t.muted} />
          </Pressable>
        </View>
      </Animated.ScrollView>
      {/* Back pinned; "Settings" moves into the bar once the big title has scrolled under it. */}
      <PinnedBar
        y={scrollY}
        from={4}
        to={44}
        bg={t.bg}
        fg={t.text}
        line={t.border}
        title="Settings"
        left={<CircleButton icon={ArrowLeft} color={t.text} label="Back" onPress={() => router.back()} />}
      />
    </View>
  );
}

const mb = (bytes: number) => (bytes / 1_048_576).toFixed(bytes < 10_485_760 ? 1 : 0);

/** The update downloading: a bar that fills, with how much has arrived. No size yet: just what has arrived. */
function DownloadBar({ progress }: { progress: DownloadProgress | null }) {
  const t = useTheme();
  const fraction = progress?.total ? Math.min(1, progress.received / progress.total) : null;
  const label = !progress
    ? "Checking for the latest version…"
    : progress.total
      ? `Downloading ${progress.version} · ${Math.round(fraction! * 100)}% · ${mb(progress.received)} of ${mb(progress.total)} MB`
      : `Downloading ${progress.version} · ${mb(progress.received)} MB`;
  return (
    <View style={{ gap: 8 }} accessibilityRole="progressbar" accessibilityValue={fraction === null ? undefined : { min: 0, max: 100, now: Math.round(fraction * 100) }}>
      <View style={{ height: 10, borderRadius: 5, backgroundColor: t.subtle, overflow: "hidden" }}>
        <View style={{ width: `${Math.round((fraction ?? 0) * 100)}%`, height: "100%", borderRadius: 5, backgroundColor: t.text }} />
      </View>
      <T size={13} color={t.muted}>
        {label}
      </T>
    </View>
  );
}

/** Android only: the widget is drawn by the same code as the real one, which iOS (SwiftUI) doesn't share. */
function WidgetPreviewSlot() {
  const { WidgetPrefsPreview } = require("@/widgets/android/preview") as typeof import("@/widgets/android/preview");
  return <WidgetPrefsPreview />;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The coral of the dot on the home screen's settings button: the same colour marks the section it points to. */
const CORAL = "#F27655";

function Panel({ children, highlight }: { children: React.ReactNode; highlight?: boolean }) {
  const t = useTheme();
  return (
    <View
      style={{
        // Highlighted: a quiet hint (a faint coral edge), not an alarm. The coral dot on the row says the rest.
        backgroundColor: t.surface,
        borderRadius: RADIUS.sheet - 8,
        borderWidth: 1,
        borderColor: highlight ? hexA(CORAL, 0.45) : t.border,
        padding: 16,
      }}
    >
      {children}
    </View>
  );
}

function Row({ icon: Icon, title, detail, dot }: { icon: typeof Cloud; title: string; detail?: string; dot?: boolean }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
      <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: t.subtle, alignItems: "center", justifyContent: "center" }}>
        <Icon size={20} color={t.text} />
        {/* Same dot as on the home screen's settings button. */}
        {dot && <View style={{ position: "absolute", top: 0, right: 0, width: 10, height: 10, borderRadius: 5, backgroundColor: CORAL, borderWidth: 2, borderColor: t.surface }} />}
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
