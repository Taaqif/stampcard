import { HOUSEHOLD_ROLE_LABELS, type HouseholdRole } from "@stampcard/shared";
import { Copy, Share } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { copyText } from "@/lib/clipboard";
import { cn } from "@/lib/utils";

/** What each role can do, in a word or two (shown under the role pickers). */
export const ROLE_HINTS: Record<HouseholdRole, string> = {
  manager: "Runs the household and edits its cards",
  contributor: "Can edit",
  viewer: "View only",
};

/** A role picker: household roles, or (`card`) the two a single card can be shared with. */
export function RoleSelect({
  value,
  onChange,
  card,
  disabled,
  className,
}: {
  value: HouseholdRole;
  onChange: (role: HouseholdRole) => void;
  card?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  const roles: HouseholdRole[] = card ? ["contributor", "viewer"] : ["manager", "contributor", "viewer"];
  return (
    <Select value={value} onValueChange={(v) => onChange(v as HouseholdRole)} disabled={disabled}>
      {/* The closed picker shows just the role (the hint is in the list): same height as the inputs beside it. */}
      <SelectTrigger className={cn("w-36 shrink-0 font-semibold", className)} aria-label="Role">
        <SelectValue>{HOUSEHOLD_ROLE_LABELS[value]}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {roles.map((r) => (
          <SelectItem key={r} value={r}>
            <span className="flex flex-col items-start">
              <span className="font-semibold">{HOUSEHOLD_ROLE_LABELS[r]}</span>
              <span className="text-xs text-muted-foreground">{ROLE_HINTS[r]}</span>
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** A link just made (invitation or public link): shown once, with copy and the system share sheet. */
export function LinkBox({ url, label, note }: { url: string; label: string; note?: string }) {
  const share = async () => {
    try {
      await navigator.share({ url });
    } catch (e) {
      if ((e as Error).name !== "AbortError") await copyText(url, label);
    }
  };
  return (
    <div className="space-y-2 rounded-2xl bg-muted p-3">
      <div className="flex items-center gap-2">
        <input
          readOnly
          value={url}
          onFocus={(e) => e.currentTarget.select()}
          aria-label={label}
          className="min-w-0 flex-1 truncate rounded-lg bg-background px-3 py-2 font-mono text-xs"
        />
        <Button type="button" size="sm" variant="outline" onClick={() => void copyText(url, label)}>
          <Copy /> Copy
        </Button>
        {typeof navigator.share === "function" && (
          <Button type="button" size="sm" variant="outline" onClick={() => void share()} aria-label="Share link">
            <Share />
          </Button>
        )}
      </div>
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
    </div>
  );
}

/** "in 3 days", "in 5 hours": when something expires. */
export function untilText(iso: string) {
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return "expired";
  const h = ms / 3600_000;
  if (h < 1) return `in ${Math.max(1, Math.round(ms / 60_000))} min`;
  if (h < 48) return `in ${Math.round(h)} hour${Math.round(h) === 1 ? "" : "s"}`;
  return `in ${Math.round(h / 24)} days`;
}
