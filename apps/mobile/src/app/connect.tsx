import type { ServerInfo } from "@stampcard/shared";
import * as WebBrowser from "expo-web-browser";
import { router, useFocusEffect } from "expo-router";
import { ArrowLeft, KeyRound, LogIn, QrCode, Server, Sparkles } from "lucide-react-native";
import { useCallback, useState } from "react";
import { KeyboardAvoidingView, View } from "react-native";
import Animated, { FadeIn, FadeInDown, useAnimatedScrollHandler, useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, CircleButton, hexA } from "@/components/buttons";
import { Field, Input } from "@/components/form";
import { PinnedBar, useBarHeight } from "@/components/pinned-bar";
import { T } from "@/components/text";
import { errorMessage } from "@/lib/api";
import { takeScan } from "@/lib/scan";
import { useSettings } from "@/lib/settings";
import { checkServer, demoLogin, exchangeSsoCode, guardDemo, loginWithPassword, pairWithCode } from "@/lib/sync";
import { useTheme } from "@/lib/theme";

/** Parse the web app's pairing QR: stampcard://pair?server=<url>&code=<code>. */
export function parsePairUrl(raw: string): { server: string; code: string } | null {
  const m = /^stampcard:\/\/pair\?(.*)$/i.exec(raw.trim());
  if (!m) return null;
  const q = new URLSearchParams(m[1]);
  const server = q.get("server");
  const code = q.get("code");
  return server && code ? { server, code } : null;
}

/**
 * Connect this phone to a self-hosted server. Cards already on the phone are uploaded (nothing is lost or
 * duplicated); afterwards the phone keeps working offline and syncs in the background.
 */
export default function Connect() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
  });
  const barH = useBarHeight();
  const settings = useSettings();
  const [url, setUrl] = useState(settings.server?.url ?? "");
  const [server, setServer] = useState<{ url: string; info: ServerInfo } | null>(null);
  const [code, setCode] = useState("");
  const [email, setEmail] = useState(settings.server?.user.email ?? "");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (what: string, fn: () => Promise<void>) => {
    setBusy(what);
    setError(null);
    try {
      await fn();
      router.dismissTo("/");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  // QR from the web app's "Connect the mobile app" screen: pairs in one go.
  useFocusEffect(
    useCallback(() => {
      const r = takeScan();
      const pair = r && parsePairUrl(r.value);
      if (pair) void run("qr", () => pairWithCode(pair.server, pair.code));
      else if (r) setError("That QR code isn't a Stamp Card pairing code.");
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  const check = async () => {
    setBusy("check");
    setError(null);
    try {
      setServer(await checkServer(url));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const sso = async () => {
    if (!server) return;
    try {
      guardDemo(server.url, server.info);
    } catch (e) {
      setError(errorMessage(e));
      return;
    }
    const res = await WebBrowser.openAuthSessionAsync(`${server.url}/api/auth/oidc/start?return=${encodeURIComponent("stampcard://auth")}`, "stampcard://auth");
    if (res.type !== "success") return;
    const ssoCode = new URL(res.url).searchParams.get("code");
    if (ssoCode) await run("sso", () => exchangeSsoCode(server.url, server.info.instanceName, ssoCode));
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior="padding">
      <Animated.ScrollView
        keyboardShouldPersistTaps="handled"
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingTop: barH + 6, paddingHorizontal: 20, paddingBottom: insets.bottom + 32, gap: 20 }}
      >
        <View style={{ gap: 8 }}>
          <T weight="black" size={36} tight>
            {settings.server?.needsReconnect ? "Reconnect" : "Connect to a server"}
          </T>
          <T size={16} color={t.muted}>
            Sync with your own Stamp Card server to share cards with your household and use them on the web. This phone keeps
            working offline either way.
          </T>
        </View>

        <Button title="Scan the QR code from the web app" icon={QrCode} onPress={() => router.push("/scan")} loading={busy === "qr"} />
        <T size={13} color={t.muted} style={{ marginTop: -10, textAlign: "center" }}>
          On the web: Settings → Connect the mobile app
        </T>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <View style={{ flex: 1, height: 1, backgroundColor: t.border }} />
          <T weight="bold" size={12} color={t.muted}>
            OR
          </T>
          <View style={{ flex: 1, height: 1, backgroundColor: t.border }} />
        </View>

        <Field label="Server address">
          <Input
            value={url}
            onChangeText={(v) => (setUrl(v), setServer(null))}
            placeholder="cards.example.com"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            returnKeyType="go"
            onSubmitEditing={() => void check()}
          />
        </Field>
        {!server && <Button title="Continue" icon={Server} variant="outline" onPress={() => void check()} loading={busy === "check"} disabled={!url.trim()} />}

        {server && (
          <Animated.View entering={FadeInDown.duration(260)} style={{ gap: 20 }}>
            <T weight="extrabold" size={20} tight>
              {server.info.instanceName}
            </T>
            {server.info.demo && (
              <View style={{ gap: 8 }}>
                <Button title="Try the demo" icon={Sparkles} onPress={() => void run("demo", () => demoLogin(server.url))} loading={busy === "demo"} />
                <T size={13} color={t.muted}>
                  {`A demo with made-up cards, shared by everyone trying it. It all resets every ${server.info.demo.resetMinutes} minutes.`}
                </T>
              </View>
            )}
            <Field label="Pairing code" hint="Shown under the QR code on the web, e.g. ABCD-EFGH.">
              <Input value={code} onChangeText={setCode} placeholder="XXXX-XXXX" autoCapitalize="characters" autoCorrect={false} mono />
            </Field>
            <Button title="Pair" icon={KeyRound} onPress={() => void run("code", () => pairWithCode(server.url, code))} loading={busy === "code"} disabled={!code.trim()} />

            {server.info.auth.local && (
              <View style={{ gap: 12 }}>
                <T weight="bold" size={14} color={t.muted}>
                  Or sign in
                </T>
                <Input value={email} onChangeText={setEmail} placeholder="Email" autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
                <Input value={password} onChangeText={setPassword} placeholder="Password" secureTextEntry autoComplete="password" />
                <Button
                  title="Sign in"
                  icon={LogIn}
                  variant="outline"
                  onPress={() => void run("password", () => loginWithPassword(server.url, email, password))}
                  loading={busy === "password"}
                  disabled={!email || !password}
                />
              </View>
            )}
            {server.info.auth.oidc.enabled && (
              <Button title={server.info.auth.oidc.buttonLabel || "Sign in with SSO"} variant="outline" onPress={() => void sso()} loading={busy === "sso"} />
            )}
          </Animated.View>
        )}

        {error && (
          <Animated.View entering={FadeIn} style={{ backgroundColor: hexA("#dc2626", 0.12), borderRadius: 14, padding: 12 }}>
            <T weight="semibold" size={14} color={t.danger}>
              {error}
            </T>
          </Animated.View>
        )}
      </Animated.ScrollView>
      <PinnedBar
        y={scrollY}
        from={4}
        to={44}
        bg={t.bg}
        fg={t.text}
        line={t.border}
        title={settings.server?.needsReconnect ? "Reconnect" : "Connect"}
        left={<CircleButton icon={ArrowLeft} color={t.text} label="Back" onPress={() => router.back()} />}
      />
    </KeyboardAvoidingView>
  );
}
