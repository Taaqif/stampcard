import type { ImportResult, PairingCode } from "@stampcard/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleArrowUp, ExternalLink, FileUp, Home, KeyRound, LogOut, Smartphone } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Page, PageHeader } from "@/components/app-shell";
import { Barcode } from "@/components/barcode";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useLogout, useMe, useServerInfo } from "@/hooks/use-auth";
import { api, errorMessage } from "@/lib/api";
import { useUpdate } from "@/hooks/use-update";
import { useHouseholds, useInvites } from "@/hooks/use-sharing";
import { Link } from "react-router";
import { REPO_URL, useVersionLabel } from "@/lib/version";

function Section({ id, icon: Icon, title, children }: { id?: string; icon: typeof Home; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24 rounded-[1.5rem] bg-background p-6 shadow-sm ring-1 ring-border">
      <h2 className="mb-4 flex items-center gap-2 text-lg font-extrabold tracking-tight">
        <Icon className="size-5" /> {title}
      </h2>
      {children}
    </section>
  );
}

export function SettingsPage() {
  const me = useMe().data!;
  const info = useServerInfo().data;
  const logout = useLogout();
  const version = useVersionLabel();
  const update = useUpdate();

  useEffect(() => {
    if (window.location.hash) document.querySelector(window.location.hash)?.scrollIntoView();
  }, []);

  return (
    <Page>
      <PageHeader title="Settings" back />
      <div className="grid items-start gap-4 md:grid-cols-2">
      {update && (
        <div className="space-y-4 rounded-[1.5rem] border bg-card p-5 md:col-span-2">
          <div className="flex items-center gap-3.5">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-muted">
              <CircleArrowUp className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-bold">Version {update.version} is available</p>
              <p className="truncate text-sm text-muted-foreground">You have {version.replace(/^Stamp Card /, "")}</p>
            </div>
          </div>
          <Button asChild variant="outline" className="h-12 w-full rounded-2xl font-bold">
            <a href={update.url} target="_blank" rel="noreferrer">
              <ExternalLink /> View the release
            </a>
          </Button>
        </div>
      )}
      <div className="rounded-[1.5rem] bg-foreground p-6 text-background md:col-span-2">
        <p className="text-2xl font-black tracking-tight">{me.name}</p>
        <p className="opacity-70">{me.email}</p>
        <p className="mt-3 inline-block rounded-full bg-background/15 px-3 py-1 text-xs font-bold tracking-widest uppercase">{me.role}</p>
      </div>

      <HouseholdSection />
      <PairSection />
      <ImportSection />
      {info?.auth.local && !info.demo && <PasswordSection hasPassword={me.hasPassword} />}
      {info?.demo && (
        <Section icon={KeyRound} title="Password">
          <p className="text-sm text-muted-foreground">Turned off in the demo: everyone shares this account, so it has no password.</p>
        </Section>
      )}

      </div>
      <div className="mt-6 flex flex-col items-center gap-3 sm:flex-row sm:justify-between">
        <p className="text-xs text-muted-foreground">
          <a href={REPO_URL} target="_blank" rel="noreferrer" title="Stamp Card on GitHub" className="hover:text-foreground hover:underline underline-offset-2">
            {version}
          </a>
          {update && (
            <>
              {" · "}
              <a href={update.url} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-foreground">
                v{update.version} is available
              </a>
            </>
          )}
        </p>
        <Button variant="outline" className="h-12 w-full rounded-2xl font-bold sm:w-auto sm:px-8" onClick={() => void logout()}>
          <LogOut /> Sign out
        </Button>
      </div>
    </Page>
  );
}

function HouseholdSection() {
  const households = useHouseholds().data ?? [];
  const invites = useInvites().data ?? [];
  return (
    <Section icon={Home} title="Households & sharing">
      <p className="text-sm text-muted-foreground">
        {households.length
          ? `You're in ${households.length === 1 ? households[0]!.name : `${households.length} households`}. `
          : "Make a household to share cards with the people you live with. "}
        Share a single card, or make a timed public link, from the card's sharing button.
      </p>
      <Button asChild variant="outline" className="mt-4 h-12 px-5 font-bold">
        <Link to="/households">
          Manage households
          {invites.length > 0 && (
            <span className="rounded-full bg-primary px-2 py-0.5 text-xs text-primary-foreground">
              {invites.length} invitation{invites.length === 1 ? "" : "s"}
            </span>
          )}
        </Link>
      </Button>
    </Section>
  );
}

function ImportSection() {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);

  async function upload(file: File) {
    setBusy(true);
    setResult(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const r = await api<ImportResult>("/import/catima", { method: "POST", body: form });
      setResult(r);
      await qc.invalidateQueries({ queryKey: ["cards"] });
      toast.success(`Imported ${r.imported} card${r.imported === 1 ? "" : "s"}`);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section id="import" icon={FileUp} title="Import from Catima">
      <p className="text-sm text-muted-foreground">
        In Catima, open <em>Import/Export → Export</em> and leave the password empty. Upload the <code>.zip</code> (keeps
        logos) or <code>catima.csv</code>. Duplicates are skipped.
      </p>
      <label className="mt-4 flex h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed font-bold hover:bg-muted">
        <FileUp className="size-5" /> {busy ? "Importing…" : "Choose export file"}
        <input
          type="file"
          accept=".zip,.csv,application/zip,text/csv"
          className="sr-only"
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void upload(f);
            e.target.value = "";
          }}
        />
      </label>
      {result && (
        <div className="mt-4 rounded-xl bg-muted p-3 text-sm">
          <p className="font-semibold">
            {result.imported} imported · {result.skipped} already added
          </p>
          {result.errors.map((e) => (
            <p key={e} className="text-destructive">
              {e}
            </p>
          ))}
        </div>
      )}
    </Section>
  );
}

function PasswordSection({ hasPassword }: { hasPassword: boolean }) {
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form).entries());
    setBusy(true);
    try {
      await api("/auth/password", { method: "POST", body: data });
      toast.success("Password updated. Other devices were signed out.");
      form.reset();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Section icon={KeyRound} title={hasPassword ? "Change password" : "Set a password"}>
      <form onSubmit={submit} className="space-y-3">
        {hasPassword && (
          <div className="space-y-2">
            <Label htmlFor="currentPassword">Current password</Label>
            <Input id="currentPassword" name="currentPassword" type="password" required autoComplete="current-password" />
          </div>
        )}
        <div className="space-y-2">
          <Label htmlFor="newPassword">New password</Label>
          <Input id="newPassword" name="newPassword" type="password" required minLength={10} autoComplete="new-password" />
        </div>
        <Button type="submit" disabled={busy} className="h-12 px-5 font-bold">
          {busy ? "Saving…" : "Update password"}
        </Button>
      </form>
    </Section>
  );
}

function PairSection() {
  const [pair, setPair] = useState<PairingCode | null>(null);
  const [left, setLeft] = useState(0);
  const [busy, setBusy] = useState(false);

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
    try {
      setPair(await api<PairingCode>("/auth/pair", { method: "POST" }));
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const server = pair?.server ?? window.location.origin;
  const link = pair ? `stampcard://pair?server=${encodeURIComponent(server)}&code=${pair.code}` : "";

  return (
    <Section icon={Smartphone} title="Connect the mobile app">
      <p className="text-sm text-muted-foreground">
        The app works on its own without a server. To sync it with this account, choose <em>Connect to a server</em> in
        the app and scan this code. Cards already on the phone are merged in.
      </p>
      {pair ? (
        <div className="mt-4 grid items-center gap-5 sm:grid-cols-[auto_1fr]">
          <div className="mx-auto w-44 rounded-2xl bg-white p-3">
            <Barcode format="QR_CODE" value={link} />
          </div>
          <div className="text-center sm:text-left">
            <p className="text-xs font-bold tracking-widest text-muted-foreground uppercase">Or type</p>
            <p className="font-mono text-3xl font-black tracking-wider">{pair.code}</p>
            <p className="mt-2 text-xs text-muted-foreground">Server</p>
            <p className="font-mono text-sm font-semibold break-all">{server}</p>
            <p className="mt-3 text-xs font-semibold text-muted-foreground">
              Expires in {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")} · single use
            </p>
          </div>
        </div>
      ) : (
        <Button onClick={() => void start()} disabled={busy} className="mt-4 h-12 px-5 font-bold">
          <Smartphone /> Pair a phone
        </Button>
      )}
    </Section>
  );
}
