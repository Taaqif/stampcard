import { router } from "expo-router";
import { Server, Smartphone } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import Animated, { FadeInDown, FadeInUp, ZoomIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "@/components/buttons";
import { Input } from "@/components/form";
import { StampMark } from "@/components/stamp-mark";
import { T } from "@/components/text";
import { updateSettings } from "@/lib/settings";
import { useTheme } from "@/lib/theme";

/** First launch: use the app on its own (default), or connect to a Stamp Card server. */
export default function Welcome() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [name, setName] = useState("");
  return (
    <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: insets.top + 48, paddingBottom: insets.bottom + 24, paddingHorizontal: 24 }}>
      {/* One soft overshoot, then it settles: damping ratio ~0.7 (damping / (2 * sqrt(stiffness * mass))). */}
      <Animated.View entering={ZoomIn.springify().damping(20).stiffness(190).mass(1)} style={{ alignSelf: "flex-start" }}>
        <StampMark size={84} color={t.text} />
      </Animated.View>
      <Animated.View entering={FadeInDown.delay(120).duration(400)} style={{ marginTop: 28, gap: 10 }}>
        <T weight="black" size={44} tight>
          Every loyalty card, in your pocket.
        </T>
        <T size={17} color={t.muted}>
          Scan your cards once. They live on this phone, work with no signal, and sit on your home screen as widgets.
        </T>
      </Animated.View>

      <View style={{ flex: 1 }} />

      <Animated.View entering={FadeInUp.delay(260).duration(400)} style={{ gap: 12 }}>
        <Input value={name} onChangeText={setName} placeholder="Your name (optional)" autoCapitalize="words" returnKeyType="done" />
        <Button
          title="Start on this phone"
          icon={Smartphone}
          onPress={() => {
            updateSettings({ onboarded: true, name: name.trim() });
            router.replace("/");
          }}
        />
        <Button title="Connect to a server" icon={Server} variant="outline" onPress={() => router.push("/connect")} />
        <T size={13} color={t.muted} style={{ textAlign: "center", marginTop: 4 }}>
          You can connect to a self-hosted server any time later. Your cards come with you.
        </T>
      </Animated.View>
    </View>
  );
}
