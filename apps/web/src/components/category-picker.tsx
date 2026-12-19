import { CATEGORY_PRESETS, categoriesOf, normalizeCategory } from "@stampcard/shared";
import { Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { useCards } from "@/hooks/use-cards";
import { cn } from "@/lib/utils";

/**
 * Pick a card's category: presets and the ones already in use (tap the chosen one again for none), or type a new
 * one. Categories are each person's own, like favourites.
 */
export function CategoryPicker({ value, onChange }: { value: string | null; onChange: (v: string | null) => void }) {
  const { data: cards } = useCards();
  const used = useMemo(() => categoriesOf(cards ?? []), [cards]);
  const options = useMemo(() => {
    const all = [...used, ...CATEGORY_PRESETS.filter((p) => !used.some((u) => u.toLowerCase() === p.toLowerCase()))];
    if (value && !all.includes(value)) all.unshift(value);
    return all;
  }, [used, value]);
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState("");
  const commit = () => {
    const v = normalizeCategory(draft, used);
    if (v) onChange(v);
    setTyping(false);
    setDraft("");
  };
  const chip = "inline-flex h-10 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold transition-colors";
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Category">
        {options.map((c) => {
          const on = value === c;
          return (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(on ? null : c)}
              className={cn(chip, on ? "border-foreground bg-foreground text-background" : "hover:bg-accent")}
            >
              {c}
            </button>
          );
        })}
        <button type="button" onClick={() => setTyping((x) => !x)} className={cn(chip, typing ? "border-foreground" : "hover:bg-accent")}>
          <Plus className="size-4" /> New
        </button>
      </div>
      {typing && (
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commit();
            }
            if (e.key === "Escape") setTyping(false);
          }}
          onBlur={commit}
          placeholder="Category name"
          maxLength={40}
          autoFocus
        />
      )}
    </div>
  );
}
