import { HOUSEHOLD_ROLE_LABELS, type Card, type HouseholdRole } from "@stampcard/shared";
import { Check, Home, Link2, Mail, Plus, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { LinkBox, RoleSelect, untilText } from "@/components/sharing-ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { useCardSharing, useSharingAction } from "@/hooks/use-sharing";
import { errorMessage } from "@/lib/api";
import { cn } from "@/lib/utils";

/** How long a public link lasts. */
const DURATIONS = [
  { value: "1h", label: "1 hour", ms: 3600_000 },
  { value: "1d", label: "1 day", ms: 24 * 3600_000 },
  { value: "7d", label: "7 days", ms: 7 * 24 * 3600_000 },
  { value: "30d", label: "30 days", ms: 30 * 24 * 3600_000 },
  { value: "custom", label: "Until…", ms: 0 },
] as const;

/** Local date-time for <input type="datetime-local"> (no seconds, no zone). */
const localInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

/** Who sees the card: its households, people it's shared with, and its timed public links. The owner's only. */
export function CardSharingSheet({ card, open, onOpenChange }: { card: Card; open: boolean; onOpenChange: (o: boolean) => void }) {
  const { data: s } = useCardSharing(card.id, open);
  const action = useSharingAction(card.id);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<HouseholdRole>("viewer");
  // The one-time URL of a just-made invitation / link, with its id: shown until that one is cancelled or revoked.
  const [newInvite, setNewInvite] = useState<{ id: string; url: string } | null>(null);
  const [duration, setDuration] = useState<(typeof DURATIONS)[number]["value"]>("1d");
  const [until, setUntil] = useState(() => localInput(new Date(Date.now() + 24 * 3600_000)));
  const [details, setDetails] = useState(false);
  /** The link just made: marked New in the list. */
  const [newLinkId, setNewLinkId] = useState<string | null>(null);
  const inviteLink = newInvite && s?.invites.some((i) => i.id === newInvite.id) ? newInvite.url : null;
  const fail = (e: unknown) => toast.error(errorMessage(e));
  const run = (path: string, method: string, body?: unknown, done?: (r: { url?: string; id?: string }) => void) =>
    action.mutate({ path, method, body }, { onSuccess: (r) => done?.(r), onError: fail });

  const invite = (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    run("/invites", "POST", { email: email.trim(), role }, (r) => {
      setNewInvite(r.url && r.id ? { id: r.id, url: r.url } : null);
      setEmail("");
      toast.success("Invitation sent");
    });
  };

  const makeLink = () => {
    const d = DURATIONS.find((x) => x.value === duration)!;
    const at = d.value === "custom" ? new Date(until) : new Date(Date.now() + d.ms);
    run("/links", "POST", { expiresAt: at.toISOString(), includeDetails: details }, (r) => {
      setNewLinkId(r.id ?? null);
      toast.success("Link created");
    });
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle className="text-2xl font-black tracking-tighter">Sharing</SheetTitle>
          <SheetDescription>Who can see {card.name}. Only you can change this.</SheetDescription>
        </SheetHeader>
        {!s ? (
          <p className="px-4 text-sm text-muted-foreground">Loading…</p>
        ) : (
          <div className="space-y-8 px-4 pb-8">
            {/* Households */}
            <section className="space-y-2">
              <h3 className="flex items-center gap-2 font-extrabold">
                <Home className="size-4" /> Households
              </h3>
              {s.households.length ? (
                <ul className="divide-y rounded-2xl border">
                  {s.households.map((h) => (
                    <li key={h.id}>
                      <label className="flex cursor-pointer items-center gap-3 p-3">
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-semibold">{h.name}</p>
                          <p className="text-sm text-muted-foreground">
                            {h.memberCount} member{h.memberCount === 1 ? "" : "s"}
                          </p>
                        </div>
                        <Switch
                          checked={h.shared}
                          disabled={action.isPending}
                          onCheckedChange={(on) => run(`/households/${h.id}`, on ? "PUT" : "DELETE")}
                          aria-label={`Share with ${h.name}`}
                        />
                      </label>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">
                  You're not in a household.{" "}
                  <Link to="/households" className="font-semibold text-foreground underline underline-offset-2">
                    Create one
                  </Link>{" "}
                  to share cards with the people you live with.
                </p>
              )}
            </section>

            {/* People */}
            <section className="space-y-2">
              <h3 className="flex items-center gap-2 font-extrabold">
                <Mail className="size-4" /> People
              </h3>
              {(s.people.length > 0 || s.invites.length > 0) && (
                <ul className="divide-y rounded-2xl border">
                  {s.people.map((p) => (
                    <li key={p.id} className="flex items-center gap-2 p-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold">{p.name}</p>
                        <p className="truncate text-sm text-muted-foreground">{p.email}</p>
                      </div>
                      <RoleSelect card value={p.role} onChange={(r) => run(`/people/${p.id}`, "PATCH", { role: r })} className="h-9 w-32 text-sm" />
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Stop sharing with ${p.name}`}
                        onClick={() => confirm(`Stop sharing ${card.name} with ${p.name}?`) && run(`/people/${p.id}`, "DELETE")}
                      >
                        <X />
                      </Button>
                    </li>
                  ))}
                  {s.invites.map((i) => (
                    <li key={i.id} className="flex items-center gap-2 p-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold">{i.email}</p>
                        <p className="truncate text-sm text-muted-foreground">
                          Invited · {HOUSEHOLD_ROLE_LABELS[i.role]} · expires {untilText(i.expiresAt)}
                        </p>
                      </div>
                      <Button variant="ghost" size="sm" onClick={() => run(`/invites/${i.id}`, "DELETE")}>
                        Cancel
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              <form onSubmit={invite} className="flex flex-wrap gap-2">
                <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email address" autoComplete="off" className="basis-full" />
                <RoleSelect card value={role} onChange={setRole} className="flex-1" />
                <Button type="submit" className="h-12 px-4 font-bold" disabled={!email.trim() || action.isPending}>
                  <Plus /> Invite
                </Button>
              </form>
              {inviteLink && (
                <LinkBox url={inviteLink} label="Invitation link" note="It waits for them when they sign in with that address. Or send this link (works once, for 14 days)." />
              )}
            </section>

            {/* Public links */}
            {!s.linksEnabled && s.demo && (
              <section className="space-y-2">
                <h3 className="flex items-center gap-2 font-extrabold">
                  <Link2 className="size-4" /> Public links
                </h3>
                <p className="text-sm text-muted-foreground">
                  Turned off in the demo. On your own server, a public link lets anyone open this card (barcode and number) with
                  no account, until it expires.
                </p>
              </section>
            )}
            {s.linksEnabled && (
              <section className="space-y-2">
                <h3 className="flex items-center gap-2 font-extrabold">
                  <Link2 className="size-4" /> Public links
                </h3>
                <p className="text-sm text-muted-foreground">
                  Anyone with the link sees this card (barcode and number), no account needed, until it expires.
                </p>
                {s.links.length > 0 && (
                  <ul className="divide-y rounded-2xl border">
                    {s.links.map((l) => (
                      <li key={l.id} className={cn("space-y-2 p-3", l.id === newLinkId && "bg-primary/5")}>
                        <div className="flex items-center gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold">
                              Expires {untilText(l.expiresAt)}
                              {l.id === newLinkId && <span className="ml-2 text-xs font-bold text-primary">New</span>}
                            </p>
                            <p className="text-sm text-muted-foreground">
                              {l.includeDetails ? "With details" : "Barcode only"} · opened {l.views} time{l.views === 1 ? "" : "s"}
                            </p>
                          </div>
                          <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={() => run(`/links/${l.id}`, "DELETE")}>
                            Revoke
                          </Button>
                        </div>
                        {l.url && <LinkBox url={l.url} label="Link" />}
                      </li>
                    ))}
                  </ul>
                )}
                <div className="space-y-3 rounded-2xl border p-3">
                  <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Link lasts">
                    {DURATIONS.map((d) => (
                      <button
                        key={d.value}
                        type="button"
                        role="radio"
                        aria-checked={duration === d.value}
                        onClick={() => setDuration(d.value)}
                        className={cn(
                          "rounded-full border px-3 py-1.5 text-sm font-semibold transition",
                          duration === d.value ? "border-foreground bg-foreground text-background" : "hover:bg-accent",
                        )}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                  {duration === "custom" && (
                    <Input
                      type="datetime-local"
                      value={until}
                      min={localInput(new Date(Date.now() + 5 * 60_000))}
                      max={localInput(new Date(Date.now() + 90 * 24 * 3600_000))}
                      onChange={(e) => setUntil(e.target.value)}
                    />
                  )}
                  <label className="flex items-center justify-between gap-3 text-sm">
                    <span>
                      <span className="font-semibold">Include details and notes</span>
                      <span className="block text-muted-foreground">Secret details (like a PIN) are never shown.</span>
                    </span>
                    <Switch checked={details} onCheckedChange={setDetails} />
                  </label>
                  <Button className="h-12 w-full font-bold" disabled={action.isPending} onClick={makeLink}>
                    <Link2 /> Create link
                  </Button>
                </div>
              </section>
            )}

            {action.isPending && (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Check className="size-3" /> Saving…
              </p>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
