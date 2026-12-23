import type { PairingCode } from "@stampcard/shared";
import { Download, LayoutGrid, RefreshCw, ScanLine, Smartphone, WifiOff } from "lucide-react";
import { useEffect, useState } from "react";
import { Barcode } from "@/components/barcode";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api, errorMessage } from "@/lib/api";
import { REPO_URL } from "@/lib/version";

/** Where the app is downloaded: the newest GitHub release carries the Android APK (and an unsigned iOS build). */
const DOWNLOAD_URL = `${REPO_URL}/releases/latest`;

const FEATURES = [
  { icon: WifiOff, title: "Works offline", text: "Every card on your phone, no signal needed at the till." },
  { icon: LayoutGrid, title: "Home-screen widgets", text: "A barcode ready to scan without opening the app." },
  { icon: ScanLine, title: "Scan to add", text: "Point the camera at a card's barcode to add it." },
  { icon: RefreshCw, title: "Stays in sync", text: "Cards, favourites and sharing match this account." },
];

/** The mobile app: what it does, where to get it, and a pairing code to connect it to this account. */
export function PairPhoneDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-3xl font-black tracking-tighter">Your cards, on your phone.</DialogTitle>
          <DialogDescription className="text-base">
            The Stamp Card app for Android and iPhone keeps your cards with you and works with no server at all, or
            connected to this account.
          </DialogDescription>
        </DialogHeader>

        <ul className="grid gap-3 sm:grid-cols-2">
          {FEATURES.map((f) => (
            <li key={f.title} className="flex gap-3 rounded-2xl bg-muted/60 p-3">
              <f.icon className="mt-0.5 size-5 shrink-0" />
              <div>
                <p className="font-bold">{f.title}</p>
                <p className="text-sm text-muted-foreground">{f.text}</p>
              </div>
            </li>
          ))}
        </ul>

        <div className="grid gap-4 sm:grid-cols-2">
          <Step n={1} title="Get the app">
            <div className="flex items-center gap-4">
              <div className="w-24 shrink-0 rounded-xl bg-white p-2">
                <Barcode format="QR_CODE" value={DOWNLOAD_URL} />
              </div>
              <p className="text-sm text-muted-foreground">Scan with your phone, or open the download page.</p>
            </div>
            <Button asChild variant="outline" className="h-11 w-full font-bold">
              <a href={DOWNLOAD_URL} target="_blank" rel="noreferrer">
                <Download /> Download
              </a>
            </Button>
            <p className="text-xs text-muted-foreground">
              Android: install the <span className="font-semibold">.apk</span>. iPhone: sideload the{" "}
              <span className="font-semibold">.ipa</span> with AltStore or Sideloadly.
            </p>
          </Step>
          <Step n={2} title="Connect it to this account">
            <PairingCodePanel active={open} />
          </Step>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-2xl p-4 ring-1 ring-border">
      <h3 className="flex items-center gap-2 font-extrabold">
        <span className="grid size-6 place-items-center rounded-full bg-foreground text-xs font-black text-background">{n}</span>
        {title}
      </h3>
      {children}
    </section>
  );
}

/** A one-time pairing code (QR and typed), made when asked for and counted down until it expires. */
function PairingCodePanel({ active }: { active: boolean }) {
  const [pair, setPair] = useState<PairingCode | null>(null);
  const [left, setLeft] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Closing the dialog drops the code: a fresh one each time it's opened.
  useEffect(() => {
    if (!active) setPair(null);
  }, [active]);

  useEffect(() => {
    if (!pair) return;
    const tick = () => {
      const s = Math.max(0, Math.round((new Date(pair.expiresAt).getTime() - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) setPair(null);
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [pair]);

  async function start() {
    setBusy(true);
    setError(null);
    try {
      setPair(await api<PairingCode>("/auth/pair", { method: "POST" }));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const server = pair?.server ?? window.location.origin;
  const link = pair ? `stampcard://pair?server=${encodeURIComponent(server)}&code=${pair.code}` : "";

  if (!pair) {
    return (
      <>
        <p className="text-sm text-muted-foreground">
          In the app, open <span className="font-semibold">Settings → Connect to a server</span>, then scan the code
          shown here. Cards already on the phone are merged in.
        </p>
        <Button onClick={() => void start()} disabled={busy} className="mt-auto h-11 w-full font-bold">
          <Smartphone /> {busy ? "…" : "Show pairing code"}
        </Button>
        {error && <p className="text-sm font-medium text-destructive">{error}</p>}
      </>
    );
  }
  return (
    <div className="flex items-center gap-4">
      <div className="w-28 shrink-0 rounded-xl bg-white p-2">
        <Barcode format="QR_CODE" value={link} />
      </div>
      <div className="min-w-0">
        <p className="text-xs font-bold tracking-widest text-muted-foreground uppercase">Or type</p>
        <p className="font-mono text-xl font-black tracking-wider whitespace-nowrap">{pair.code}</p>
        <p className="mt-1 truncate font-mono text-xs text-muted-foreground" title={server}>
          {server}
        </p>
        <p className="mt-2 text-xs font-semibold text-muted-foreground">
          Expires in {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")} · single use
        </p>
      </div>
    </div>
  );
}
