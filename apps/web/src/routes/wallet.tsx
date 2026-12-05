import type { Card } from "@stampcard/shared";
import { Plus, Search, Upload } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { PageHeader } from "@/components/app-shell";
import { CardStack } from "@/components/card-stack";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useCards } from "@/hooks/use-cards";

type Sort = "name" | "recent";

export function WalletPage() {
  const { data: cards, isPending, error } = useCards();
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>(() => (localStorage.getItem("wallet-sort") as Sort) ?? "name");

  const { favorites, rest } = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = (cards ?? [])
      .filter((c) => !needle || c.name.toLowerCase().includes(needle) || c.notes.toLowerCase().includes(needle))
      .sort(sort === "recent" ? byRecent : byName);
    return { favorites: list.filter((c) => c.favorite), rest: list.filter((c) => !c.favorite) };
  }, [cards, q, sort]);

  const changeSort = (s: Sort) => {
    setSort(s);
    localStorage.setItem("wallet-sort", s);
  };

  return (
    <div className="mx-auto max-w-xl px-4">
      <PageHeader title="Wallet">
        <div className="flex rounded-full bg-background p-1 text-sm font-bold shadow-sm ring-1 ring-border">
          {(["name", "recent"] as const).map((s) => (
            <button
              key={s}
              onClick={() => changeSort(s)}
              className={`rounded-full px-3 py-1.5 transition ${sort === s ? "bg-foreground text-background" : "text-muted-foreground"}`}
            >
              {s === "name" ? "A–Z" : "Recent"}
            </button>
          ))}
        </div>
      </PageHeader>

      {cards && cards.length > 5 && (
        <div className="relative mb-6">
          <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search cards"
            className="h-12 rounded-2xl bg-background pl-12 text-base shadow-sm"
            type="search"
          />
        </div>
      )}

      {isPending && (
        <div className="overflow-hidden rounded-[1.75rem]">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-20 rounded-none border-b border-background" />
          ))}
        </div>
      )}
      {error && <p className="rounded-xl bg-destructive/10 p-4 font-medium text-destructive">{error.message}</p>}

      {cards && cards.length === 0 && <EmptyState />}

      {favorites.length > 0 && (
        <section className="mb-8">
          <SectionTitle>Favourites</SectionTitle>
          <CardStack cards={favorites} />
        </section>
      )}
      {rest.length > 0 && (
        <section>
          {favorites.length > 0 && <SectionTitle>All cards</SectionTitle>}
          <CardStack cards={rest} />
        </section>
      )}
      {cards && cards.length > 0 && favorites.length + rest.length === 0 && (
        <p className="py-12 text-center font-medium text-muted-foreground">No cards match “{q}”.</p>
      )}

      <Link
        to="/cards/new"
        aria-label="Add card"
        className="fixed right-5 bottom-[calc(1.25rem+env(safe-area-inset-bottom))] z-20 grid size-16 place-items-center rounded-2xl bg-foreground text-background shadow-2xl shadow-black/30 transition hover:scale-105 active:scale-95"
      >
        <Plus className="size-8" strokeWidth={3} />
      </Link>
    </div>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h2 className="mb-3 px-1 text-xs font-extrabold tracking-[0.2em] text-muted-foreground uppercase">{children}</h2>;
}

function EmptyState() {
  return (
    <div className="rounded-[1.75rem] border-2 border-dashed bg-background p-10 text-center">
      <p className="text-2xl font-black tracking-tight">No cards yet.</p>
      <p className="mt-2 text-muted-foreground">Scan the barcode on a loyalty card to add it, or bring your cards over from Catima.</p>
      <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
        <Button asChild size="lg" className="h-12 rounded-xl font-bold">
          <Link to="/cards/new?scan=1">
            <Plus /> Add a card
          </Link>
        </Button>
        <Button asChild size="lg" variant="outline" className="h-12 rounded-xl font-bold">
          <Link to="/settings#import">
            <Upload /> Import from Catima
          </Link>
        </Button>
      </div>
    </div>
  );
}

const byName = (a: Card, b: Card) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
const byRecent = (a: Card, b: Card) => (b.lastUsedAt ?? "").localeCompare(a.lastUsedAt ?? "") || byName(a, b);
