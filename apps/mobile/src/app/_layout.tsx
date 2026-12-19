import { router, Stack, usePathname, useRootNavigationState } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import * as SystemUI from "expo-system-ui";
import { useEffect } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { bootstrap } from "@/lib/bootstrap";
import { installCrashLog } from "@/lib/crash-log";
import { useSettings } from "@/lib/settings";
import { useTheme } from "@/lib/theme";

void SplashScreen.preventAutoHideAsync();
SplashScreen.setOptions({ fade: true, duration: 200 });
bootstrap();

// As early as possible: the last error that reached the top is kept for Settings to show (see lib/crash-log.ts).
installCrashLog();

/**
 * Opened from a widget or link (stampcard://card/…), the card screen still gets the wallet underneath it. Without
 * that the card was the only screen: closing had nothing to go back to, and the replace that followed could leave
 * the see-through card screen behind on Android, invisible but catching every tap.
 */
export const unstable_settings = { initialRouteName: "index" };

export default function RootLayout() {
  const t = useTheme();
  const { onboarded } = useSettings();
  const pathname = usePathname();
  const navReady = !!useRootNavigationState()?.key;
  // Before the first-launch choice (this phone, or a server) nothing else makes sense, wherever a link pointed:
  // a widget's "add a card" tap after the app's data was cleared, a card link, a pairing link without a server…
  useEffect(() => {
    if (!navReady || onboarded) return;
    if (["/", "/welcome", "/connect", "/pair"].includes(pathname)) return;
    router.replace("/welcome");
  }, [navReady, onboarded, pathname]);
  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(t.bg);
  }, [t.bg]);
  useEffect(() => {
    // Everything is local (SQLite, embedded fonts): the first frame is ready immediately.
    void SplashScreen.hideAsync();
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: t.bg }}>
      <StatusBar style={t.scheme === "dark" ? "light" : "dark"} />
      {/* ios_from_right: a quick (short-duration) slide with the old screen easing aside; Android's slide_from_right
          runs at the system's medium duration and felt sluggish. iOS uses its own push either way. */}
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.bg }, animation: "ios_from_right" }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="welcome" options={{ animation: "fade" }} />
        {/* The card screen draws its own grow-out-of-the-tile animation over the wallet. */}
        <Stack.Screen
          name="card/[id]/index"
          options={{ presentation: "transparentModal", animation: "none", contentStyle: { backgroundColor: "transparent" }, gestureEnabled: false }}
        />
        <Stack.Screen name="card/[id]/edit" />
        <Stack.Screen name="card/[id]/sharing" />
        <Stack.Screen
          name="card/[id]/category"
          options={{ presentation: "formSheet", sheetAllowedDetents: "fitToContents", sheetGrabberVisible: true, sheetCornerRadius: 28, contentStyle: { backgroundColor: t.surface } }}
        />
        <Stack.Screen name="new" />
        <Stack.Screen name="scan" options={{ presentation: "fullScreenModal", animation: "fade", contentStyle: { backgroundColor: "#000" } }} />
        <Stack.Screen
          name="view"
          options={{ presentation: "formSheet", sheetAllowedDetents: "fitToContents", sheetGrabberVisible: true, sheetCornerRadius: 28, contentStyle: { backgroundColor: t.surface } }}
        />
        <Stack.Screen name="settings" />
        <Stack.Screen name="archived" />
        <Stack.Screen name="households" />
        <Stack.Screen name="invite/[token]" />
        <Stack.Screen name="connect" />
        <Stack.Screen name="pair" options={{ animation: "fade" }} />
      </Stack>
    </GestureHandlerRootView>
  );
}
