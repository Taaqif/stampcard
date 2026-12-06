import { isBarcodeFormat, type BarcodeFormat } from "@stampcard/shared";
import { BrowserMultiFormatReader, type IScannerControls } from "@zxing/browser";
import { BarcodeFormat as ZxingFormat, DecodeHintType } from "@zxing/library";
import { ImageUp, Keyboard, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";

export type ScanResult = { value: string; format: BarcodeFormat | null };

const FORMATS = [
  ZxingFormat.QR_CODE,
  ZxingFormat.EAN_13,
  ZxingFormat.EAN_8,
  ZxingFormat.UPC_A,
  ZxingFormat.UPC_E,
  ZxingFormat.CODE_128,
  ZxingFormat.CODE_39,
  ZxingFormat.CODE_93,
  ZxingFormat.CODABAR,
  ZxingFormat.ITF,
  ZxingFormat.PDF_417,
  ZxingFormat.AZTEC,
  ZxingFormat.DATA_MATRIX,
];

function makeReader() {
  const hints = new Map<DecodeHintType, unknown>([
    [DecodeHintType.POSSIBLE_FORMATS, FORMATS],
    [DecodeHintType.TRY_HARDER, true],
  ]);
  return new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 120 });
}

function toResult(text: string, zxingFormat: number): ScanResult {
  const name = ZxingFormat[zxingFormat];
  return { value: text, format: isBarcodeFormat(name) ? name : null };
}

/** Full-screen camera scanner. Needs HTTPS (or localhost) for camera access. */
export function Scanner({
  onResult,
  onClose,
  onManual,
}: {
  onResult: (r: ScanResult) => void;
  onClose: () => void;
  /** Close the scanner and let the user type the number instead. */
  onManual?: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(
    window.isSecureContext ? null : "Camera needs HTTPS. Upload a photo or type the number instead.",
  );
  const done = useRef(false);

  useEffect(() => {
    if (!window.isSecureContext || !videoRef.current) return;
    const reader = makeReader();
    let controls: IScannerControls | undefined;
    let stopped = false;
    reader
      .decodeFromConstraints(
        { video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } } },
        videoRef.current,
        (result) => {
          if (result && !done.current) {
            done.current = true;
            navigator.vibrate?.(60);
            controls?.stop();
            onResult(toResult(result.getText(), result.getBarcodeFormat()));
          }
        },
      )
      .then((c) => {
        controls = c;
        if (stopped) c.stop();
      })
      .catch((e: unknown) => {
        setError(
          e instanceof DOMException && e.name === "NotAllowedError"
            ? "Camera permission denied. Allow camera access or type the number."
            : "Couldn't start the camera.",
        );
      });
    return () => {
      stopped = true;
      controls?.stop();
    };
  }, [onResult]);

  async function fromImage(file: File) {
    const url = URL.createObjectURL(file);
    try {
      const result = await makeReader().decodeFromImageUrl(url);
      onResult(toResult(result.getText(), result.getBarcodeFormat()));
    } catch {
      setError("No barcode found in that image. Try a sharper, closer photo.");
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  // Portal: keeps the overlay clear of parent layout styles (e.g. space-y margins).
  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col bg-black text-white">
      <video ref={videoRef} className="absolute inset-0 size-full object-cover" muted playsInline />
      {/* Viewfinder */}
      <div className="pointer-events-none absolute inset-0 grid place-items-center">
        <div className="aspect-[4/3] w-[80%] max-w-md rounded-3xl shadow-[0_0_0_100vmax_rgba(0,0,0,0.55)] ring-4 ring-white" />
      </div>
      <div className="relative flex items-center justify-between p-4 pt-[max(1rem,env(safe-area-inset-top))]">
        <p className="text-lg font-extrabold">Scan barcode</p>
        <Button size="icon" variant="secondary" className="rounded-full" onClick={onClose} aria-label="Close scanner">
          <X />
        </Button>
      </div>
      <div className="relative mt-auto flex flex-col items-center gap-3 p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-center">
        {error ? (
          <p className="rounded-xl bg-white/10 p-3 text-sm font-medium backdrop-blur">{error}</p>
        ) : (
          <p className="text-sm font-medium text-white/80">Line the barcode up inside the frame</p>
        )}
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-white px-5 py-3 text-sm font-bold text-black">
          <ImageUp className="size-4" /> Scan from photo
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={(e) => e.target.files?.[0] && void fromImage(e.target.files[0])}
          />
        </label>
        {onManual && (
          <button
            type="button"
            onClick={onManual}
            className="mx-auto flex items-center gap-2 rounded-full px-4 py-2 text-sm font-bold text-white underline-offset-4 hover:underline"
          >
            <Keyboard className="size-4" /> Enter the number manually
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}
