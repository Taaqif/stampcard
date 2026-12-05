import { KeyRound } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { BrandMark } from "@/components/brand";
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

  if (me.data) return <Navigate to="/" replace />;
  if (info.isPending || me.isPending) return <FullPageSpinner />;
  const auth = info.data?.auth;
  // On a fresh install the first account becomes the admin: go straight to sign-up.
  const setup = !!auth?.setupRequired && auth.local;
  const effectiveMode = setup ? "register" : mode;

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
      navigate("/", { replace: true });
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
              {setup ? "Set up your server." : effectiveMode === "login" ? "Welcome back." : "Create account."}
            </h1>
            <p className="mt-2 text-muted-foreground">
              {setup
                ? "Create the first account. It becomes the administrator."
                : info.data?.instanceName && info.data.instanceName !== "Stamp Card"
                  ? info.data.instanceName
                  : "Every loyalty card, on your own server."}
            </p>
          </div>

          {error && <p className="rounded-xl bg-destructive/10 p-3 text-sm font-medium text-destructive">{error}</p>}

          {auth?.local && (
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
              {auth.local && (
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

          {auth?.local && auth.registration && !setup && (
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

const DEMO = [
  { name: "Corner Coffee", color: "#0a0a0a" },
  { name: "Green Grocer", color: "#00704a" },
  { name: "Sunny Bakery", color: "#f5c518", dark: true },
  { name: "Red Rooster", color: "#e4002b" },
  { name: "Blue Lagoon Swim", color: "#006491" },
];

function DecorativeStack() {
  return (
    <div className="absolute inset-0 flex items-center justify-center p-16">
      <ul className="w-full max-w-md -rotate-6 overflow-hidden rounded-[2rem] shadow-2xl shadow-black/50">
        {DEMO.map((d) => (
          <li key={d.name} className="flex items-center gap-4 px-6 py-5" style={{ backgroundColor: d.color, color: d.dark ? "#0a0a0a" : "#fff" }}>
            <span className="grid size-12 place-items-center rounded-full border-2 border-current text-xl font-black">{d.name[0]}</span>
            <span className="text-xl font-extrabold tracking-tight">{d.name}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
