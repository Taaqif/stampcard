import { router } from "expo-router";
import { Server, Smartphone } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import Animated, { Easing, FadeInDown, FadeInUp, Keyframe, ZoomIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "@/components/buttons";
import { Input } from "@/components/form";
import { StampMark } from "@/components/stamp-mark";
import { T } from "@/components/text";
import { updateSettings } from "@/lib/settings";
import { useTheme } from "@/lib/theme";

const WORD = 42;
const WORD_LINE = Math.round(WORD * 1.08);

/** One word of the name rising out of a clip, a beat after the stamp lands. */
function Word({ children, delay, color }: { children: string; delay: number; color?: string }) {
  const rise = new Keyframe({
    0: { opacity: 0, transform: [{ translateY: WORD_LINE }] },
    100: { opacity: 1, transform: [{ translateY: 0 }], easing: Easing.out(Easing.cubic) },
  })
    .delay(delay)
    .duration(520);
  return (
    <View style={{ height: WORD_LINE, overflow: "hidden" }}>
      <Animated.View entering={rise}>
        <T weight="black" size={WORD} tight color={color}>
          {children}
        </T>
      </Animated.View>
    </View>
  );
}

/** First launch: use the app on its own (default), or connect to a Stamp Card server. */
export default function Welcome() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [name, setName] = useState("");
  return (
    <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: insets.top + 48, paddingBottom: insets.bottom + 24, paddingHorizontal: 24 }}>
      {/* One soft overshoot, then it settles: damping ratio ~0.7 (damping / (2 * sqrt(stiffness * mass))). */}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 18 }}>
        <Animated.View entering={ZoomIn.springify().damping(20).stiffness(190).mass(1)}>
          <StampMark size={84} color={t.text} />
        </Animated.View>
        {/* The app's name, which the screen never said: it follows the stamp, word by word. */}
        <View accessible accessibilityRole="header" accessibilityLabel="Stamp Card">
          <Word delay={260}>Stamp</Word>
          <Word delay={380} color="#F27655">
            Card
          </Word>
        </View>
      </View>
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
