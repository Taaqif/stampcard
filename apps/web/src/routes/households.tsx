import { HOUSEHOLD_ROLE_LABELS, type Household, type HouseholdRole, type IncomingInvite } from "@stampcard/shared";
import { Check, Home, LogOut, Mail, Pencil, Plus, Trash2, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { Page, PageHeader } from "@/components/app-shell";
import { LinkBox, RoleSelect, untilText } from "@/components/sharing-ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useMe } from "@/hooks/use-auth";
import { useAnswerInvite, useHouseholdAction, useHouseholds, useInvites } from "@/hooks/use-sharing";
import { errorMessage } from "@/lib/api";

/** Households you're in (and run), and invitations waiting for you. */
export function HouseholdsPage() {
  const { data: households, isPending } = useHouseholds();
  const { data: invites } = useInvites();
  const action = useHouseholdAction();
  const [name, setName] = useState("");

  const create = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    action.mutate(
      { path: "", method: "POST", body: { name: name.trim() } },
      { onSuccess: () => (setName(""), toast.success(`${name.trim()} created`)), onError: (e) => toast.error(errorMessage(e)) },
    );
  };

  return (
    <Page>
      <PageHeader title="Households" back />
      <div className="space-y-4 pb-10">
        {invites && invites.length > 0 && <Invitations invites={invites} />}
        <JoinWithLink />

        <p className="max-w-2xl text-muted-foreground">
          Share cards with the people you live or shop with. Everyone in a household sees the cards added to it;
          contributors and managers can edit them too. Add a card to a household from the card's <strong>Sharing</strong>.
        </p>

        {isPending ? null : households?.length ? (
          households.map((h) => <HouseholdPanel key={h.id} household={h} />)
        ) : (
          <div className="rounded-[1.5rem] border-2 border-dashed p-8 text-center text-muted-foreground">
            <Home className="mx-auto mb-2 size-8" />
            You're not in a household yet. Create one, then invite people.
          </div>
        )}

        <form onSubmit={create} className="flex gap-2 rounded-[1.5rem] bg-background p-4 shadow-sm ring-1 ring-border">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="New household, e.g. Home" maxLength={80} />
          <Button type="submit" className="h-12 px-4 font-bold" disabled={!name.trim() || action.isPending}>
            <Plus /> Create
          </Button>
        </form>
      </div>
    </Page>
  );
}

/** Paste the link someone sent (or just its code): opens the invitation, where joining is one tap. */
function JoinWithLink() {
  const navigate = useNavigate();
  const [text, setText] = useState("");
  const token = text.trim().match(/\/invite\/([A-Za-z0-9_-]{16,})/)?.[1] ?? (/^[A-Za-z0-9_-]{16,}$/.test(text.trim()) ? text.trim() : null);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (token) navigate(`/invite/${token}`);
        else toast.error("That's not an invitation link. Paste the whole link you were sent.");
      }}
      className="flex flex-wrap items-center gap-2 rounded-[1.5rem] bg-background p-4 shadow-sm ring-1 ring-border"
    >
      <p className="w-full text-sm font-bold">Got an invitation link?</p>
      <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste it here" className="min-w-0 flex-1" />
      <Button type="submit" variant="outline" className="h-12 px-4 font-bold" disabled={!text.trim()}>
        Open
      </Button>
    </form>
  );
}

function Invitations({ invites }: { invites: IncomingInvite[] }) {
  const answer = useAnswerInvite();
  const navigate = useNavigate();
  return (
    <section className="space-y-2 rounded-[1.5rem] bg-foreground p-5 text-background">
      <h2 className="flex items-center gap-2 text-lg font-extrabold tracking-tight">
        <Mail className="size-5" /> Invitations
      </h2>
      {invites.map((i) => (
        <div key={i.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-background/10 p-3">
          {i.kind === "card" && <span className="size-9 shrink-0 rounded-xl" style={{ backgroundColor: i.color }} />}
          <div className="min-w-0 flex-1">
            <p className="font-bold">
              {i.kind === "household" ? `Join ${i.name}` : `${i.name} card`}
            </p>
            <p className="text-sm opacity-70">
              From {i.invitedBy} · {HOUSEHOLD_ROLE_LABELS[i.role]} · expires {untilText(i.expiresAt)}
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="secondary"
              className="font-bold"
              disabled={answer.isPending}
              onClick={() =>
                answer.mutate(
                  { id: i.id, accept: true },
                  {
                    onSuccess: (r) => {
                      toast.success(i.kind === "household" ? `You joined ${i.name}` : `${i.name} added to your cards`);
                      if (r.kind === "card" && r.cardId) navigate(`/cards/${r.cardId}`);
                    },
                    onError: (e) => toast.error(errorMessage(e)),
                  },
                )
              }
            >
              <Check /> Join
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="text-background hover:bg-background/15 hover:text-background"
              disabled={answer.isPending}
              onClick={() => answer.mutate({ id: i.id, accept: false })}
            >
              Not now
            </Button>
          </div>
        </div>
      ))}
    </section>
  );
}

function HouseholdPanel({ household: h }: { household: Household }) {
  const me = useMe().data!;
  const action = useHouseholdAction();
  const manager = h.role === "manager";
  const [renaming, setRenaming] = useState(false);
  const [newName, setNewName] = useState(h.name);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<HouseholdRole>("viewer");
  const [link, setLink] = useState<string | null>(null);
  const fail = (e: unknown) => toast.error(errorMessage(e));
  const run = (path: string, method: string, body?: unknown, done?: (r: { url?: string }) => void) =>
    action.mutate({ path: `/${h.id}${path}`, method, body }, { onSuccess: (r) => done?.(r), onError: fail });

  const invite = (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    run("/invites", "POST", { email: email.trim(), role }, (r) => {
      setLink(r.url ?? null);
      setEmail("");
      toast.success("Invitation sent");
    });
  };

  return (
    <section className="rounded-[1.5rem] bg-background p-5 shadow-sm ring-1 ring-border sm:p-6">
      <div className="mb-4 flex items-start gap-3">
        {renaming ? (
          <form
            className="flex flex-1 gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              run("", "PATCH", { name: newName.trim() }, () => setRenaming(false));
            }}
          >
            <Input value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={80} autoFocus className="font-bold" />
            <Button type="submit" className="h-12 px-4" disabled={!newName.trim()}>
              Save
            </Button>
            <Button type="button" variant="ghost" className="h-12 px-4" onClick={() => setRenaming(false)}>
              Cancel
            </Button>
          </form>
        ) : (
          <div className="min-w-0 flex-1">
            <h2 className="flex items-center gap-2 text-2xl font-black tracking-tight">
              {h.name}
              {manager && (
                <button onClick={() => (setNewName(h.name), setRenaming(true))} className="rounded-full p-1.5 text-muted-foreground hover:bg-accent" aria-label="Rename">
                  <Pencil className="size-4" />
                </button>
              )}
            </h2>
            <p className="text-sm text-muted-foreground">
              {HOUSEHOLD_ROLE_LABELS[h.role]} · {h.cardCount} card{h.cardCount === 1 ? "" : "s"} · {h.members.length} member{h.members.length === 1 ? "" : "s"}
            </p>
          </div>
        )}
      </div>

      <ul className="divide-y rounded-2xl border">
        {h.members.map((m) => {
          const self = m.id === me.id;
          return (
            <li key={m.id} className="flex items-center gap-3 p-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-muted text-sm font-black">
                {m.name.trim().charAt(0).toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{self ? `${m.name} (you)` : m.name}</p>
                <p className="truncate text-sm text-muted-foreground">{m.email}</p>
              </div>
              {manager && !self ? (
                <>
                  <RoleSelect value={m.role} onChange={(r) => run(`/members/${m.id}`, "PATCH", { role: r })} className="h-9 text-sm" />
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove ${m.name}`}
                    onClick={() => confirm(`Remove ${m.name} from ${h.name}? They'll stop seeing its cards.`) && run(`/members/${m.id}`, "DELETE")}
                  >
                    <X />
                  </Button>
                </>
              ) : (
                <span className="text-sm font-semibold text-muted-foreground">{HOUSEHOLD_ROLE_LABELS[m.role]}</span>
              )}
            </li>
          );
        })}
        {h.invites.map((i) => (
          <li key={i.id} className="flex items-center gap-3 p-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-full border-2 border-dashed text-muted-foreground">
              <Mail className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{i.email}</p>
              <p className="truncate text-sm text-muted-foreground">
                Invited as {HOUSEHOLD_ROLE_LABELS[i.role].toLowerCase()} · expires {untilText(i.expiresAt)}
              </p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => run(`/invites/${i.id}`, "DELETE")}>
              Cancel
            </Button>
          </li>
        ))}
      </ul>

      {manager && (
        <form onSubmit={invite} className="mt-4 space-y-2">
          <div className="flex flex-wrap gap-2">
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Invite by email"
              autoComplete="off"
              className="min-w-48 flex-1"
            />
            <RoleSelect value={role} onChange={setRole} />
            <Button type="submit" className="h-12 px-4 font-bold" disabled={!email.trim() || action.isPending}>
              <Mail /> Invite
            </Button>
          </div>
          {link && (
            <LinkBox
              url={link}
              label="Invitation link"
              note="It's waiting for them when they sign in with that address. Or send this link (works once, for 14 days)."
            />
          )}
        </form>
      )}

      <div className="mt-4 flex flex-wrap justify-end gap-2">
        {manager && (
          <Button
            variant="ghost"
            className="h-12 px-4 text-destructive hover:text-destructive"
            onClick={() => confirm(`Delete ${h.name}? Everyone in it stops seeing its cards (their own cards stay theirs).`) && run("", "DELETE")}
          >
            <Trash2 /> Delete household
          </Button>
        )}
        <Button
          variant="outline"
          className="h-12 px-4"
          onClick={() => confirm(`Leave ${h.name}? You'll stop seeing its cards.`) && run(`/members/${me.id}`, "DELETE")}
        >
          <LogOut /> Leave
        </Button>
      </div>
    </section>
  );
}
