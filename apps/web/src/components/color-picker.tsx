import { Pipette } from "lucide-react";
import { useEffect, useState } from "react";
import { HexColorPicker } from "react-colorful";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { readableOn } from "@/lib/color";
import { cn } from "@/lib/utils";

type Props = {
  value: string;
  onChange: (hex: string) => void;
  /** Highlight the trigger when the current colour isn't one of the swatches. */
  active?: boolean;
  className?: string;
};

/** Custom colour: saturation/hue picker + hex input in a popover. */
export function ColorPicker({ value, onChange, active, className }: Props) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);

  const commitDraft = (raw: string) => {
    const hex = raw.trim().replace(/^#?/, "#").toLowerCase();
    if (/^#[0-9a-f]{6}$/.test(hex)) onChange(hex);
    else if (/^#[0-9a-f]{3}$/.test(hex)) onChange(`#${[...hex.slice(1)].map((c) => c + c).join("")}`);
    else setDraft(value);
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Custom colour"
          className={cn(
            "grid size-10 place-items-center rounded-xl ring-offset-2 ring-offset-background transition active:scale-95",
            active ? "ring-2 ring-foreground" : "border-2 border-dashed",
            className,
          )}
          style={active ? { backgroundColor: value, color: readableOn(value) } : undefined}
        >
          <Pipette className="size-4" strokeWidth={2.5} />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-64 space-y-3 p-3" align="start">
        <HexColorPicker
          color={value}
          onChange={onChange}
          className="sc-color-picker"
        />
        <div className="flex items-center gap-2">
          <span className="size-10 shrink-0 rounded-lg ring-1 ring-border" style={{ backgroundColor: value }} />
          <Input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={(e) => commitDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commitDraft(e.currentTarget.value);
              }
            }}
            aria-label="Hex colour"
            spellCheck={false}
            maxLength={7}
            className="h-10 font-mono uppercase"
          />
        </div>
      </PopoverContent>
    </Popover>
  );
}
