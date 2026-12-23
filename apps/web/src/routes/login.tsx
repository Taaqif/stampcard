import { KeyRound, Sparkles } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Navigate, useLocation, useNavigate, useSearchParams } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Barcode } from "@/components/barcode";
import { BrandMark } from "@/components/brand";
import { readableOn } from "@/lib/color";
import { FullPageSpinner } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useMe, useServerInfo } from "@/hooks/use-auth";
import { api, errorMessage } from "@/lib/api";

export function LoginPage() {
  const info = useServerInfo();
  const me = useMe();
  const [params] = useSearchParams();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [error, setError] = useState<string | null>(params.get("error"));
  const [busy, setBusy] = useState(false);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  // Back to the page that sent us here (e.g. an invitation link), never off-site.
  const fromState = (location.state as { from?: unknown } | null)?.from;
  const from = typeof fromState === "string" && fromState.startsWith("/") && !fromState.startsWith("//") ? fromState : "/";

  if (me.data) return <Navigate to={from} replace />;
  if (info.isPending || me.isPending) return <FullPageSpinner />;
  const auth = info.data?.auth;
  // On a fresh install the first account becomes the admin: go straight to sign-up.
  const setup = !!auth?.setupRequired && auth.local;
  const effectiveMode = setup ? "register" : mode;
  const demo = info.data?.demo;

  async function tryDemo() {
    setBusy(true);
    setError(null);
    try {
      await api("/auth/demo", { method: "POST" });
      await qc.invalidateQueries({ queryKey: ["me"] });
      navigate(from, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      const body = Object.fromEntries(form.entries());
      await api(effectiveMode === "login" ? "/auth/login" : "/auth/register", { method: "POST", body });
      await qc.invalidateQueries({ queryKey: ["me"] });
      void qc.invalidateQueries({ queryKey: ["server-info"] });
      navigate(from, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-neutral-950 lg:block">
        <DecorativeStack />
      </div>
      <div className="flex flex-col justify-center px-6 py-12 sm:px-12">
        <div className="mx-auto w-full max-w-sm space-y-8">
          <BrandMark />
          <div>
            <h1 className="text-4xl font-black tracking-tighter">
              {demo ? "Try Stamp Card." : setup ? "Set up your server." : effectiveMode === "login" ? "Welcome back." : "Create account."}
            </h1>
            <p className="mt-2 text-muted-foreground">
              {demo
                ? `A demo with made-up cards, shared by everyone trying it. It all resets every ${demo.resetMinutes} minutes.`
                : setup
                ? "Create the first account. It becomes the administrator."
                : info.data?.instanceName && info.data.instanceName !== "Stamp Card"
                  ? info.data.instanceName
                  : "Every loyalty card, on your own server."}
            </p>
          </div>

          {error && <p className="rounded-xl bg-destructive/10 p-3 text-sm font-medium text-destructive">{error}</p>}

          {demo && (
            <Button onClick={() => void tryDemo()} disabled={busy} className="h-12 w-full rounded-xl text-base font-extrabold">
              <Sparkles /> {busy ? "…" : "Try the demo"}
            </Button>
          )}

          {auth?.local && !demo && (
            <form onSubmit={submit} className="space-y-4">
              {effectiveMode === "register" && (
                <div className="space-y-2">
                  <Label htmlFor="name">Name</Label>
                  <Input id="name" name="name" required autoComplete="name" className="h-12" />
                </div>
              )}
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input id="email" name="email" type="email" required autoComplete="email" className="h-12" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="password">Password</Label>
                <Input
                  id="password"
                  name="password"
                  type="password"
                  required
                  minLength={effectiveMode === "register" ? 10 : 1}
                  autoComplete={effectiveMode === "login" ? "current-password" : "new-password"}
                  className="h-12"
                />
              </div>
              <Button type="submit" disabled={busy} className="h-12 w-full rounded-xl text-base font-extrabold">
                {busy ? "…" : effectiveMode === "login" ? "Sign in" : "Create account"}
              </Button>
            </form>
          )}

          {auth?.oidc.enabled && (
            <>
              {(auth.local || demo) && (
                <div className="flex items-center gap-3 text-xs font-semibold tracking-widest text-muted-foreground uppercase">
                  <span className="h-px flex-1 bg-border" /> or <span className="h-px flex-1 bg-border" />
                </div>
              )}
              <Button asChild variant="outline" className="h-12 w-full rounded-xl text-base font-bold">
                <a href="/api/auth/oidc/start">
                  <KeyRound /> {auth.oidc.buttonLabel}
                </a>
              </Button>
            </>
          )}

          {auth?.local && auth.registration && !setup && !demo && (
            <p className="text-center text-sm text-muted-foreground">
              {effectiveMode === "login" ? "New here? " : "Already have an account? "}
              <button
                type="button"
                className="font-bold text-foreground underline-offset-4 hover:underline"
                onClick={() => {
                  setMode(effectiveMode === "login" ? "register" : "login");
                  setError(null);
                }}
              >
                {effectiveMode === "login" ? "Create an account" : "Sign in"}
              </button>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

/** The art beside the form: the card list as it looks today, with one card open over it. */
const DEMO = [
  { name: "Corner Coffee", number: "2601", color: "#F27655" },
  { name: "Green Grocer", number: "4516", color: "#00704a" },
  { name: "Sunny Bakery", number: "3641", color: "#f5c518" },
  { name: "Red Rooster", number: "0438", color: "#e4002b" },
  { name: "Blue Lagoon Swim", number: "5118", color: "#006491" },
];

function DecorativeStack() {
  const open = DEMO[1]!;
  return (
    <div aria-hidden className="absolute inset-0 flex items-center justify-center p-16">
      <div className="relative w-full max-w-md">
        <ul className="-rotate-6 overflow-hidden rounded-[1.75rem] shadow-2xl ring-1 shadow-black/60 ring-white/10 divide-y divide-white/[0.06]">
          {DEMO.map((d) => (
            <li key={d.name} className="flex items-center gap-3 py-4 pr-5 pl-3" style={{ backgroundColor: d.color, color: readableOn(d.color) }}>
              <span className="flex w-16 shrink-0 justify-center">
                <span className="grid size-12 place-items-center rounded-full border-2 border-current text-xl font-black">{d.name[0]}</span>
              </span>
              <span className="min-w-0">
                <span className="block truncate text-lg leading-tight font-extrabold tracking-tight">{d.name}</span>
                <span className="block font-mono text-sm font-bold opacity-80">•••• {d.number}</span>
              </span>
            </li>
          ))}
        </ul>
        {/* One card open, its barcode ready at the till. */}
        <div
          className="absolute -right-10 -bottom-16 w-64 rotate-3 overflow-hidden rounded-[1.75rem] shadow-2xl ring-1 shadow-black/60 ring-white/10"
          style={{ backgroundColor: open.color, color: readableOn(open.color) }}
        >
          <div className="flex items-center gap-3 px-5 pt-5 pb-4">
            <span className="grid size-9 place-items-center rounded-full border-2 border-current text-base font-black">{open.name[0]}</span>
            <span className="text-lg font-black tracking-tighter">{open.name}</span>
          </div>
          <div className="rounded-t-[1.5rem] bg-white px-5 pt-5 pb-4 text-neutral-950">
            <Barcode format="CODE_128" value={`4271 0039 ${open.number}`} className="[&>svg]:h-16" />
            <p className="mt-2 text-center font-mono text-sm font-bold tracking-wider">4271 0039 {open.number}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
