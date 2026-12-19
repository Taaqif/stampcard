import { byCustomOrder, type Card, cardSections, reorderWithin, type WalletLayout, type WalletSort } from "@stampcard/shared";
import {
  Archive,
  ArrowDownUp,
  CalendarClock,
  CalendarX,
  Check,
  Keyboard,
  LayoutGrid,
  LayoutList,
  Plus,
  ScanLine,
  Search,
  SquareUser,
  Upload,
  Users,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { Page, PageHeader, ProfileMenu } from "@/components/app-shell";
import { CardGrid } from "@/components/card-grid";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useCards } from "@/hooks/use-cards";
import { useInvites } from "@/hooks/use-sharing";
import { matchesFilter, matchesQuery, type QuickFilter } from "@/lib/search";
import { cn } from "@/lib/utils";
import { useMe, useServerInfo, useUpdatePreferences } from "@/hooks/use-auth";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function WalletPage() {
  const { data: everything, isPending, error } = useCards();
  // Archived cards have their own page (/archived), out of the wallet, its search and its filters.
  const cards = useMemo(() => everything?.filter((c) => !c.archived), [everything]);
  const archivedCount = (everything?.length ?? 0) - (cards?.length ?? 0);
  const prefs = useMe().data?.preferences;
  const instanceName = useServerInfo().data?.instanceName ?? "Stamp Card";
  const layout = prefs?.walletLayout ?? "list";
  const sort = prefs?.walletSort ?? "name";
  const group = prefs?.walletGroup ?? false;
  const order = prefs?.cardOrder;
  const update = useUpdatePreferences();
  // Search + filter survive opening a card and coming back (the wallet unmounts in between); a reload clears them.
  const [q, setQState] = useState(searchMemory.q);
  const [filter, setFilterState] = useState<QuickFilter | null>(searchMemory.filter);
  const setQ = (v: string) => setQState((searchMemory.q = v));
  const setFilter = (v: QuickFilter | null) => setFilterState((searchMemory.filter = v));
  const searchRef = useRef<HTMLInputElement>(null);

  // "/" jumps to search (unless already typing somewhere).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName) && !t.isContentEditable) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const list = useMemo(
    () =>
      (cards ?? [])
        .filter((c) => matchesFilter(c, filter) && matchesQuery(c, q))
        .sort(sort === "recent" ? byRecent : sort === "custom" ? byCustomOrder<Card>(order ?? []) : byName),
    [cards, q, filter, sort, order],
  );
  // Favourites first, then the rest: one list, or a group per category (each keeping the order above).
  const sections = useMemo(() => cardSections(list, group), [list, group]);

  // Drag a card to reorder (whole wallet only, not while searching or filtering): saves the order as shown to the
  // account (shared with the app; the newest change wins) and switches the sort to Custom.
  const reorder = (moved: string[]) => {
    const shown = sections.flatMap((s) => s.cards.map((c) => c.id));
    update.mutate({ walletSort: "custom", cardOrder: reorderWithin(shown, moved), cardOrderAt: new Date().toISOString() });
  };
  const canReorder = !q.trim() && !filter;

  const searching = q.trim() !== "" || filter !== null;
  const counts = useMemo(
    () =>
      Object.fromEntries(
        QUICK_FILTERS.map((f) => [f.value, (cards ?? []).filter((c) => matchesFilter(c, f.value)).length]),
      ) as Record<QuickFilter, number>,
    [cards],
  );
  const activeFilter = QUICK_FILTERS.find((f) => f.value === filter);

  return (
    <Page>
      <PageHeader title={instanceName} leading={<ProfileMenu />}>
        <div className="flex items-center gap-2">
          <ViewMenu layout={layout} sort={sort} group={group} />
          <Button asChild className="h-10 rounded-full px-3 font-bold sm:px-4">
            <Link to="/cards/new" aria-label="Add card">
              <Plus className="size-5" strokeWidth={3} />
              <span className="hidden sm:inline">Add card</span>
            </Link>
          </Button>
        </div>
      </PageHeader>

      <InvitationsBanner />

      {cards && cards.length > 0 && (
        <div className="mb-6 flex flex-col gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground" />
            <Input
              ref={searchRef}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && (setQ(""), e.currentTarget.blur())}
              placeholder="Search name, number, notes, details…"
              aria-label="Search cards"
              // Hide the browser's own clear "×" (ignores padding, looks like an emoji); ours is below.
              className="h-12 rounded-2xl bg-background pr-12 pl-12 text-base shadow-sm [&::-webkit-search-cancel-button]:appearance-none"
              type="search"
              enterKeyHint="search"
            />
            {q && (
              <button
                type="button"
                onClick={() => {
                  setQ("");
                  searchRef.current?.focus();
                }}
                aria-label="Clear search"
                className="absolute top-1/2 right-2 grid size-9 -translate-y-1/2 place-items-center rounded-xl text-muted-foreground transition hover:bg-muted hover:text-foreground"
              >
                <X className="size-5" />
              </button>
            )}
            {!q && (
              <kbd className="pointer-events-none absolute top-1/2 right-4 hidden -translate-y-1/2 rounded-md border bg-muted px-1.5 font-mono text-xs text-muted-foreground sm:block">
                /
              </kbd>
            )}
          </div>
          {/* Filters get their own row (phone and desktop); only ones with matches show. */}
          {QUICK_FILTERS.some((f) => counts[f.value] > 0) && (
            // One row always. Chips scroll sideways on narrow screens; Clear stays pinned on the right, outside
            // the scroller, so it's never off-screen. Padding keeps chip rings/shadows from being clipped.
            <div className="-ml-4 flex items-center gap-2 sm:-ml-6">
              <div className="flex min-w-0 flex-1 gap-2 overflow-x-auto py-1 pr-6 pl-4 [mask-image:linear-gradient(to_right,black_calc(100%-1.5rem),transparent)] [scrollbar-width:none] sm:pl-6 [&::-webkit-scrollbar]:hidden">
                {QUICK_FILTERS.filter((f) => counts[f.value] > 0 || filter === f.value).map(
                  ({ value, label, icon: Icon }) => (
                    <FilterChip
                      key={value}
                      active={filter === value}
                      onClick={() => setFilter(filter === value ? null : value)}
                    >
                      <Icon /> {label} <span className="opacity-60">{counts[value]}</span>
                    </FilterChip>
                  ),
                )}
              </div>
              {filter && (
                <button
                  type="button"
                  onClick={() => setFilter(null)}
                  className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-bold whitespace-nowrap text-muted-foreground transition hover:bg-muted hover:text-foreground [&_svg]:size-4"
                >
                  <X /> Clear
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {isPending && (
        <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-36 rounded-2xl" />
          ))}
        </div>
      )}
      {/* With saved cards (offline, server down) keep showing them; only an empty wallet shows the error. */}
      {error && !cards && (
        <p className="rounded-xl bg-destructive/10 p-4 font-medium text-destructive">{error.message}</p>
      )}

      {cards && cards.length === 0 && <EmptyState />}

      {filter ? (
        // Quick filter on: one flat section, titled so it's clear what's being shown.
        list.length > 0 && (
          <section>
            <SectionTitle>{activeFilter?.heading}</SectionTitle>
            <CardGrid cards={list} layout={layout} />
          </section>
        )
      ) : (
        sections.map((s) => (
          <section key={s.key} className="mb-8 last:mb-0">
            {s.title && <SectionTitle>{s.title}</SectionTitle>}
            <CardGrid cards={s.cards} layout={layout} onReorder={canReorder ? reorder : undefined} />
          </section>
        ))
      )}
      {archivedCount > 0 && !searching && (
        <div className="mt-8 flex justify-center">
          <Link
            to="/archived"
            className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-bold text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <Archive className="size-4" /> Archived ({archivedCount})
          </Link>
        </div>
      )}
      {cards && cards.length > 0 && searching && list.length === 0 && (
        <div className="py-12 text-center">
          <p className="font-medium text-muted-foreground">
            No cards match{q.trim() ? ` “${q.trim()}”` : ""}
            {activeFilter ? ` in ${activeFilter.label.toLowerCase()} cards` : ""}.
          </p>
          <Button
            variant="outline"
            className="mt-4 rounded-full font-bold"
            onClick={() => {
              setQ("");
              setFilter(null);
            }}
          >
            Clear search
          </Button>
        </div>
      )}
    </Page>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="mb-3 px-1 text-xs font-extrabold tracking-[0.2em] text-muted-foreground uppercase">{children}</h2>
  );
}

function EmptyState() {
  return (
    <div className="mx-auto max-w-xl rounded-[1.75rem] border-2 border-dashed bg-background p-10 text-center">
      <p className="text-2xl font-black tracking-tight">No cards yet.</p>
      <p className="mt-2 text-muted-foreground">
        Scan a loyalty card's barcode, type its number, or bring your cards over from Catima.
      </p>
      <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
        <Button asChild size="lg" className="h-12 rounded-xl font-bold">
          <Link to="/cards/new?scan=1">
            <ScanLine /> Scan a card
          </Link>
        </Button>
        <Button asChild size="lg" variant="outline" className="h-12 rounded-xl font-bold">
          <Link to="/cards/new">
            <Keyboard /> Type the number
          </Link>
        </Button>
      </div>
      <Link
        to="/settings#import"
        className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold underline-offset-4 hover:underline"
      >
        <Upload className="size-4" /> Import from Catima
      </Link>
    </div>
  );
}

/** Someone invited you to a household or a card: a nudge to the Households page, where you answer. */
function InvitationsBanner() {
  const invites = useInvites().data ?? [];
  if (!invites.length) return null;
  const first = invites[0]!;
  return (
    <Link
      to="/households"
      className="mb-6 flex items-center gap-3 rounded-2xl bg-foreground py-3 pr-3 pl-4 text-background shadow-sm transition hover:opacity-90"
    >
      <Users className="size-5 shrink-0" />
      <p className="min-w-0 flex-1 text-sm font-semibold">
        {invites.length === 1
          ? `${first.invitedBy} invited you to ${first.kind === "household" ? "the household" : "the card"} ${first.name}`
          : `You have ${invites.length} invitations`}
      </p>
      <span className="shrink-0 rounded-full bg-background px-3 py-1 text-xs font-bold text-foreground">View</span>
    </Link>
  );
}

const QUICK_FILTERS: { value: QuickFilter; label: string; heading: string; icon: typeof Users }[] = [
  { value: "expiring", label: "Expiring", heading: "Expiring soon", icon: CalendarClock },
  { value: "expired", label: "Expired", heading: "Expired", icon: CalendarX },
  { value: "shared", label: "Shared", heading: "Shared cards", icon: Users },
];

const searchMemory: { q: string; filter: QuickFilter | null } = { q: "", filter: null };

const byName = (a: Card, b: Card) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
/*
 * "Recently used" order is frozen per page load: opening a card marks it used, and re-sorting on the way
 * back would make it jump under your finger. Each card's last-used time is remembered the first time this
 * page load sees it; a reload picks up fresh usage.
 */
const usedAtAtLoad = new Map<string, string>();
const usedAt = (c: Card) => {
  if (!usedAtAtLoad.has(c.id)) usedAtAtLoad.set(c.id, c.lastUsedAt ?? "");
  return usedAtAtLoad.get(c.id)!;
};
const byRecent = (a: Card, b: Card) => usedAt(b).localeCompare(usedAt(a)) || byName(a, b);

const LAYOUTS: { value: WalletLayout; label: string; icon: typeof LayoutGrid }[] = [
  { value: "centered", label: "Centered", icon: LayoutGrid },
  { value: "card", label: "Card", icon: SquareUser },
  { value: "list", label: "List", icon: LayoutList },
];

const SORTS: { value: WalletSort; label: string }[] = [
  { value: "name", label: "A–Z" },
  { value: "recent", label: "Recently used" },
  { value: "custom", label: "Custom (drag to reorder)" },
];

/** Layout, sort and grouping in one menu; saved to the account so they follow you across devices. */
function ViewMenu({ layout, sort, group }: { layout: WalletLayout; sort: WalletSort; group: boolean }) {
  const update = useUpdatePreferences();
  const current = LAYOUTS.find((l) => l.value === layout) ?? LAYOUTS[0]!;
  const Icon = current.icon;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="View options"
        className="flex h-10 items-center gap-2 rounded-full bg-background px-3 text-sm font-bold shadow-sm ring-1 ring-border outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring sm:px-4"
      >
        <Icon className="size-4" />
        <span className="hidden sm:inline">View</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuLabel>Layout</DropdownMenuLabel>
        {LAYOUTS.map((l) => (
          <DropdownMenuItem key={l.value} onSelect={() => update.mutate({ walletLayout: l.value })}>
            <l.icon /> {l.label}
            {l.value === layout && <Check className="ml-auto" />}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Sort</DropdownMenuLabel>
        {SORTS.map((o) => (
          <DropdownMenuItem key={o.value} onSelect={() => update.mutate({ walletSort: o.value })}>
            <ArrowDownUp /> {o.label}
            {o.value === sort && <Check className="ml-auto" />}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuCheckboxItem checked={group} onCheckedChange={(v) => update.mutate({ walletGroup: !!v })} onSelect={(e) => e.preventDefault()}>
          Group by category
        </DropdownMenuCheckboxItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function FilterChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-bold whitespace-nowrap shadow-sm ring-1 transition [&_svg]:size-4",
        active ? "bg-foreground text-background ring-foreground" : "bg-background ring-border hover:bg-accent",
      )}
    >
      {children}
    </button>
  );
}

/** Cards put away: kept, but out of the wallet and widgets. Open one to restore or delete it. */
export function ArchivedPage() {
  const { data: everything, isPending } = useCards();
  const layout = useMe().data?.preferences?.walletLayout ?? "list";
  const cards = (everything ?? [])
    .filter((c) => c.archived)
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  return (
    <Page>
      <PageHeader title="Archived" back />
      <p className="-mt-3 mb-6 px-1 text-muted-foreground">
        Kept, but hidden from your cards and widgets. Open a card to restore or delete it.
      </p>
      {isPending ? (
        <Skeleton className="h-40 rounded-[1.75rem]" />
      ) : cards.length === 0 ? (
        <p className="py-12 text-center font-medium text-muted-foreground">No archived cards.</p>
      ) : (
        <CardGrid cards={cards} layout={layout} />
      )}
    </Page>
  );
}
