import { CameraView, scanFromURLAsync, useCameraPermissions } from "expo-camera";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import { Image as ImageIcon, X } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { Linking, Pressable, StyleSheet, View } from "react-native";
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "@/components/buttons";
import { T } from "@/components/text";
import { CAMERA_TYPES, putScan, scanToResult } from "@/lib/scan";

/** Point the camera at the card's barcode. Everything happens on the phone; nothing is uploaded. */
export default function Scan() {
  const [permission, requestPermission] = useCameraPermissions();
  const insets = useSafeAreaInsets();
  const done = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const sweep = useSharedValue(0);
  useEffect(() => {
    sweep.value = withRepeat(withTiming(1, { duration: 1600 }), -1, true);
  }, [sweep]);
  const line = useAnimatedStyle(() => ({ top: `${10 + sweep.value * 80}%` }));

  const finish = (type: string, data: string) => {
    if (done.current || !data) return;
    done.current = true;
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    putScan(scanToResult(type, data));
    router.back();
  };

  const fromPhoto = async () => {
    const pick = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1 });
    if (pick.canceled || !pick.assets[0]) return;
    try {
      const [hit] = await scanFromURLAsync(pick.assets[0].uri, CAMERA_TYPES);
      if (hit) finish(hit.type, hit.data);
      else setError("No barcode found in that photo. Try a closer, sharper shot.");
    } catch {
      setError("Couldn't read that photo.");
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: "#000" }}>
      {permission?.granted ? (
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: CAMERA_TYPES }}
          onBarcodeScanned={(r) => finish(r.type, r.data)}
        />
      ) : (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 32, gap: 16 }}>
          <T weight="black" size={26} tight color="#fff" style={{ textAlign: "center" }}>
            Scan your card
          </T>
          <T color="#a1a1a1" style={{ textAlign: "center" }}>
            Stamp Card needs the camera to read the barcode. The picture never leaves your phone.
          </T>
          {permission && (
            <Button
              title={permission.canAskAgain ? "Allow camera" : "Open settings"}
              onPress={() => (permission.canAskAgain ? void requestPermission() : void Linking.openSettings())}
              style={{ backgroundColor: "#fff", alignSelf: "stretch" }}
            />
          )}
        </View>
      )}

      {permission?.granted && (
        <View pointerEvents="none" style={{ position: "absolute", left: "8%", right: "8%", top: "30%", height: "28%" }}>
          <View style={{ flex: 1, borderRadius: 28, borderWidth: 3, borderColor: "rgba(255,255,255,0.9)" }} />
          <Animated.View style={[{ position: "absolute", left: 16, right: 16, height: 2, backgroundColor: "#F27655", borderRadius: 2 }, line]} />
        </View>
      )}

      <View style={{ position: "absolute", top: insets.top + 12, left: 16, right: 16, flexDirection: "row", justifyContent: "space-between" }}>
        <Pressable onPress={() => router.back()} accessibilityLabel="Close" style={styles.round}>
          <X size={22} color="#fff" strokeWidth={2.5} />
        </Pressable>
        <Pressable onPress={() => void fromPhoto()} accessibilityLabel="Scan from a photo" style={[styles.round, { flexDirection: "row", width: "auto", paddingHorizontal: 16, gap: 8 }]}>
          <ImageIcon size={20} color="#fff" />
          <T weight="bold" size={14} color="#fff">
            From photo
          </T>
        </Pressable>
      </View>

      <View style={{ position: "absolute", bottom: insets.bottom + 32, left: 24, right: 24, alignItems: "center", gap: 8 }}>
        {error ? (
          <Animated.View entering={FadeIn} style={{ backgroundColor: "rgba(220,38,38,0.9)", borderRadius: 14, padding: 12 }}>
            <T weight="semibold" size={14} color="#fff" style={{ textAlign: "center" }}>
              {error}
            </T>
          </Animated.View>
        ) : (
          permission?.granted && (
            <T weight="semibold" size={15} color="#fff" style={{ textAlign: "center", textShadowColor: "rgba(0,0,0,0.6)", textShadowRadius: 8 }}>
              Fit the barcode inside the frame
            </T>
          )
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  round: { height: 44, minWidth: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.45)" },
});
