import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { Image } from "expo-image";
import { RotateCcw } from "lucide-react-native";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Modal, PanResponder, Pressable, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "./buttons";
import { T } from "./text";

/** The crop, as fractions of the image (0–1). */
type Box = { x: number; y: number; w: number; h: number };
const FULL: Box = { x: 0, y: 0, w: 1, h: 1 };
/** Smallest crop, as a fraction of the image's side. */
const MIN = 0.08;
/** How close (px) to a corner a touch has to start to drag that corner rather than move the box. */
const GRAB = 36;
const HANDLE = 22;

type Mode = "move" | "tl" | "tr" | "bl" | "br";

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Basic logo cropping: the image whole, with a box to drag (move it from the middle, resize from a corner). Apply
 * saves the boxed part as a new PNG and hands back its uri; the original file is left alone.
 */
export function LogoCropper({ uri, onDone, onCancel }: { uri: string | null; onDone: (uri: string) => void; onCancel: () => void }) {
  const insets = useSafeAreaInsets();
  const { width: W, height: H } = useWindowDimensions();
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [box, setBox] = useState<Box>(FULL);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setBox(FULL);
    setSize(null);
    if (!uri) return;
    let live = true;
    void Image.loadAsync(uri)
      .then((img) => live && setSize({ w: img.width, h: img.height }))
      .catch(() => live && setSize({ w: 1, h: 1 }));
    return () => {
      live = false;
    };
  }, [uri]);

  // The image drawn as large as fits the area above the buttons.
  const areaW = W - 40;
  const areaH = Math.max(160, H * 0.55);
  const view = useMemo(() => {
    if (!size) return null;
    const s = Math.min(areaW / size.w, areaH / size.h);
    return { w: size.w * s, h: size.h * s };
  }, [size, areaW, areaH]);

  // Gesture state lives in refs: the responder is made once.
  const viewRef = useRef(view);
  viewRef.current = view;
  const boxRef = useRef(box);
  boxRef.current = box;
  const start = useRef<{ mode: Mode; box: Box } | null>(null);

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => {
          const v = viewRef.current;
          if (!v) return;
          const b = boxRef.current;
          const { locationX: px, locationY: py } = e.nativeEvent;
          const corners: [Mode, number, number][] = [
            ["tl", b.x * v.w, b.y * v.h],
            ["tr", (b.x + b.w) * v.w, b.y * v.h],
            ["bl", b.x * v.w, (b.y + b.h) * v.h],
            ["br", (b.x + b.w) * v.w, (b.y + b.h) * v.h],
          ];
          const near = corners
            .map(([m, cx, cy]) => [m, Math.hypot(px - cx, py - cy)] as const)
            .sort((a, z) => a[1] - z[1])[0]!;
          start.current = { mode: near[1] <= GRAB ? near[0] : "move", box: b };
        },
        onPanResponderMove: (_, g) => {
          const v = viewRef.current;
          const s = start.current;
          if (!v || !s) return;
          const dx = g.dx / v.w;
          const dy = g.dy / v.h;
          const b = s.box;
          let { x, y, w, h } = b;
          if (s.mode === "move") {
            x = clamp(b.x + dx, 0, 1 - b.w);
            y = clamp(b.y + dy, 0, 1 - b.h);
          } else {
            const right = b.x + b.w;
            const bottom = b.y + b.h;
            if (s.mode === "tl" || s.mode === "bl") {
              x = clamp(b.x + dx, 0, right - MIN);
              w = right - x;
            } else w = clamp(b.w + dx, MIN, 1 - b.x);
            if (s.mode === "tl" || s.mode === "tr") {
              y = clamp(b.y + dy, 0, bottom - MIN);
              h = bottom - y;
            } else h = clamp(b.h + dy, MIN, 1 - b.y);
          }
          setBox({ x, y, w, h });
        },
        onPanResponderRelease: () => {
          start.current = null;
        },
      }),
    [],
  );

  const apply = async () => {
    if (!uri || !size) return;
    const whole = box.x <= 0.001 && box.y <= 0.001 && box.w >= 0.999 && box.h >= 0.999;
    if (whole) return onCancel();
    setSaving(true);
    try {
      const originX = Math.round(box.x * size.w);
      const originY = Math.round(box.y * size.h);
      const width = Math.max(1, Math.min(size.w - originX, Math.round(box.w * size.w)));
      const height = Math.max(1, Math.min(size.h - originY, Math.round(box.h * size.h)));
      const img = await ImageManipulator.manipulate(uri).crop({ originX, originY, width, height }).renderAsync();
      const out = await img.saveAsync({ format: SaveFormat.PNG });
      onDone(out.uri);
    } catch {
      onCancel();
    } finally {
      setSaving(false);
    }
  };

  const changed = box.x > 0.001 || box.y > 0.001 || box.w < 0.999 || box.h < 0.999;

  return (
    <Modal visible={!!uri} animationType="fade" transparent statusBarTranslucent navigationBarTranslucent onRequestClose={onCancel}>
      <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.92)", paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16, paddingHorizontal: 20, gap: 16 }}>
        <View style={{ gap: 4 }}>
          <T weight="black" size={24} color="#fff" style={{ letterSpacing: -0.5 }}>
            Crop logo
          </T>
          <T size={14} color="rgba(255,255,255,0.7)">
            Drag a corner to resize, or the middle to move.
          </T>
        </View>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          {!view ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <View style={{ width: view.w, height: view.h }} {...responder.panHandlers}>
              {/* A light checkerboard-ish backing so see-through logos are visible. */}
              <View pointerEvents="none" style={{ position: "absolute", inset: 0, backgroundColor: "#e9e9e9", borderRadius: 4 }} />
              <Image pointerEvents="none" source={{ uri: uri! }} style={{ width: view.w, height: view.h }} contentFit="fill" />
              {/* Dimmed outside the box. */}
              <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 0, height: box.y * view.h, backgroundColor: "rgba(0,0,0,0.6)" }} />
              <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: (box.y + box.h) * view.h, bottom: 0, backgroundColor: "rgba(0,0,0,0.6)" }} />
              <View pointerEvents="none" style={{ position: "absolute", left: 0, width: box.x * view.w, top: box.y * view.h, height: box.h * view.h, backgroundColor: "rgba(0,0,0,0.6)" }} />
              <View pointerEvents="none" style={{ position: "absolute", left: (box.x + box.w) * view.w, right: 0, top: box.y * view.h, height: box.h * view.h, backgroundColor: "rgba(0,0,0,0.6)" }} />
              <View
                pointerEvents="none"
                style={{ position: "absolute", left: box.x * view.w, top: box.y * view.h, width: box.w * view.w, height: box.h * view.h, borderWidth: 2, borderColor: "#fff" }}
              >
                {(["tl", "tr", "bl", "br"] as const).map((c) => (
                  <View
                    key={c}
                    style={{
                      position: "absolute",
                      width: HANDLE,
                      height: HANDLE,
                      borderRadius: HANDLE / 2,
                      backgroundColor: "#fff",
                      borderWidth: 2,
                      borderColor: "#0F1115",
                      left: c[1] === "l" ? -HANDLE / 2 - 1 : undefined,
                      right: c[1] === "r" ? -HANDLE / 2 - 1 : undefined,
                      top: c[0] === "t" ? -HANDLE / 2 - 1 : undefined,
                      bottom: c[0] === "b" ? -HANDLE / 2 - 1 : undefined,
                    }}
                  />
                ))}
              </View>
            </View>
          )}
        </View>
        <Pressable
          onPress={() => setBox(FULL)}
          disabled={!changed}
          style={{ alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 6, padding: 8, opacity: changed ? 1 : 0.4 }}
        >
          <RotateCcw size={16} color="#fff" />
          <T weight="bold" size={14} color="#fff">
            Reset
          </T>
        </Pressable>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Button title="Cancel" variant="outline" onPress={onCancel} style={{ flex: 1, borderColor: "rgba(255,255,255,0.3)" }} color="#fff" />
          <Button title="Apply" onPress={() => void apply()} loading={saving} disabled={!view} style={{ flex: 1, backgroundColor: "#fff" }} color="#0F1115" />
        </View>
      </View>
    </Modal>
  );
}
