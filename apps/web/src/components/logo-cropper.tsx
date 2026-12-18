import { RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** The crop, as fractions of the image (0–1). */
type Box = { x: number; y: number; w: number; h: number };
type Mode = "move" | "tl" | "tr" | "bl" | "br";
const FULL: Box = { x: 0, y: 0, w: 1, h: 1 };
/** Smallest crop, as a fraction of the image's side. */
const MIN = 0.08;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Basic logo cropping: the image whole, with a box to drag (move it from the middle, resize from a corner). Apply
 * hands back the boxed part as a PNG file. Same as the phone's cropper.
 */
export function LogoCropper({ src, onDone, onCancel }: { src: string | null; onDone: (file: File) => void; onCancel: () => void }) {
  const [box, setBox] = useState<Box>(FULL);
  const [saving, setSaving] = useState(false);
  const areaRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const drag = useRef<{ mode: Mode; box: Box; x: number; y: number } | null>(null);

  useEffect(() => setBox(FULL), [src]);

  const start = (mode: Mode) => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { mode, box, x: e.clientX, y: e.clientY };
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    const area = areaRef.current?.getBoundingClientRect();
    if (!d || !area?.width || !area.height) return;
    const dx = (e.clientX - d.x) / area.width;
    const dy = (e.clientY - d.y) / area.height;
    const b = d.box;
    let { x, y, w, h } = b;
    if (d.mode === "move") {
      x = clamp(b.x + dx, 0, 1 - b.w);
      y = clamp(b.y + dy, 0, 1 - b.h);
    } else {
      const right = b.x + b.w;
      const bottom = b.y + b.h;
      if (d.mode === "tl" || d.mode === "bl") {
        x = clamp(b.x + dx, 0, right - MIN);
        w = right - x;
      } else w = clamp(b.w + dx, MIN, 1 - b.x);
      if (d.mode === "tl" || d.mode === "tr") {
        y = clamp(b.y + dy, 0, bottom - MIN);
        h = bottom - y;
      } else h = clamp(b.h + dy, MIN, 1 - b.y);
    }
    setBox({ x, y, w, h });
  };
  const end = () => {
    drag.current = null;
  };

  const changed = box.x > 0.001 || box.y > 0.001 || box.w < 0.999 || box.h < 0.999;

  async function apply() {
    const img = imgRef.current;
    if (!img || !changed) return onCancel();
    setSaving(true);
    try {
      const W = img.naturalWidth;
      const H = img.naturalHeight;
      const sx = Math.round(box.x * W);
      const sy = Math.round(box.y * H);
      const sw = Math.max(1, Math.min(W - sx, Math.round(box.w * W)));
      const sh = Math.max(1, Math.min(H - sy, Math.round(box.h * H)));
      const canvas = document.createElement("canvas");
      canvas.width = sw;
      canvas.height = sh;
      canvas.getContext("2d")!.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
      if (blob) onDone(new File([blob], "logo.png", { type: "image/png" }));
      else onCancel();
    } catch {
      onCancel();
    } finally {
      setSaving(false);
    }
  }

  const handle = "absolute size-4 rounded-full border-2 border-[#0F1115] bg-white shadow";
  return (
    <Dialog open={!!src} onOpenChange={(o) => !o && onCancel()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="text-2xl font-black tracking-tighter">Crop logo</DialogTitle>
          <DialogDescription>Drag a corner to resize, or the middle to move.</DialogDescription>
        </DialogHeader>
        {src && (
          <div className="grid place-items-center overflow-hidden rounded-2xl bg-[#e9e9e9] p-4 select-none">
            <div ref={areaRef} className="relative touch-none" onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
              <img ref={imgRef} src={src} alt="" draggable={false} className="block max-h-[50vh] max-w-full" />
              <div
                className="absolute cursor-move border-2 border-white shadow-[0_0_0_9999px_rgba(0,0,0,0.55)]"
                style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }}
                onPointerDown={start("move")}
              >
                <span className={`${handle} -top-2 -left-2 cursor-nwse-resize`} onPointerDown={start("tl")} />
                <span className={`${handle} -top-2 -right-2 cursor-nesw-resize`} onPointerDown={start("tr")} />
                <span className={`${handle} -bottom-2 -left-2 cursor-nesw-resize`} onPointerDown={start("bl")} />
                <span className={`${handle} -right-2 -bottom-2 cursor-nwse-resize`} onPointerDown={start("br")} />
              </div>
            </div>
          </div>
        )}
        <DialogFooter className="gap-2 sm:justify-between">
          <Button type="button" variant="ghost" disabled={!changed} onClick={() => setBox(FULL)}>
            <RotateCcw /> Reset
          </Button>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={onCancel}>
              Cancel
            </Button>
            <Button type="button" disabled={saving} onClick={() => void apply()}>
              Apply
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
