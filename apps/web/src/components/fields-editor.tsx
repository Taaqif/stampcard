import { FIELD_PRESETS, type CardField } from "@stampcard/shared";
import { CalendarClock, Eye, EyeOff, Plus, X } from "lucide-react";
import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fieldIcon } from "@/lib/field-icons";
import { cn } from "@/lib/utils";
import { ExpiryPicker } from "./expiry-picker";

/** A field being edited. Preset fields (PIN, Balance…) keep their label; only custom ones can rename. */
export type EditableField = CardField & { key: number; custom: boolean };

let nextKey = 1;
export const toEditable = (fields: CardField[]): EditableField[] =>
  fields.map((f) => ({ ...f, key: nextKey++, custom: !FIELD_PRESETS.some((p) => p.label === f.label) }));

type Props = {
  fields: EditableField[];
  onFieldsChange: (v: EditableField[]) => void;
  /** Expiry is stored as a real date (for status/reminders) but edited as one of the preset rows. */
  expiresOn: string | null;
  onExpiresOnChange: (v: string | null) => void;
  showExpiry: boolean;
  onShowExpiryChange: (v: boolean) => void;
};

/** Mask with CSS where supported: a real password input makes browsers offer to "save password". */
const cssMasking = typeof CSS !== "undefined" && CSS.supports("-webkit-text-security", "disc");

const rowLabel = "flex h-12 w-32 shrink-0 items-center gap-2 rounded-md bg-muted px-3 text-sm font-semibold sm:w-40";

export function FieldsEditor({ fields, onFieldsChange, expiresOn, onExpiresOnChange, showExpiry, onShowExpiryChange }: Props) {
  const listRef = useRef<HTMLDivElement>(null);

  const update = (key: number, patch: Partial<EditableField>) =>
    onFieldsChange(fields.map((f) => (f.key === key ? { ...f, ...patch } : f)));
  const remove = (key: number) => onFieldsChange(fields.filter((f) => f.key !== key));
  const add = (field: Omit<EditableField, "key">) => {
    const key = nextKey++;
    onFieldsChange([...fields, { ...field, key }]);
    requestAnimationFrame(() =>
      listRef.current
        ?.querySelector<HTMLInputElement>(`[data-row="${key}"] ${field.custom ? "[data-label]" : "[data-value]"}`)
        ?.focus(),
    );
  };

  const used = new Set(fields.filter((f) => !f.custom).map((f) => f.label));
  const presets = FIELD_PRESETS.filter((p) => !used.has(p.label));

  return (
    <div className="space-y-2" ref={listRef}>
      {showExpiry && (
        <div className="flex gap-2">
          <span className={rowLabel}>Expiry</span>
          <div className="min-w-0 flex-1">
            <ExpiryPicker value={expiresOn} onChange={onExpiresOnChange} defaultOpen={!expiresOn} />
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-12 shrink-0"
            aria-label="Remove expiry"
            onClick={() => {
              onExpiresOnChange(null);
              onShowExpiryChange(false);
            }}
          >
            <X />
          </Button>
        </div>
      )}

      {fields.map((f) => {
        const preset = FIELD_PRESETS.find((p) => p.label === f.label);
        return (
          <div key={f.key} data-row={f.key} className="flex gap-2">
            {f.custom ? (
              <Input
                data-label
                value={f.label}
                onChange={(e) => update(f.key, { label: e.target.value })}
                placeholder="Label"
                maxLength={40}
                aria-label="Field label"
                className="h-12 w-32 shrink-0 font-semibold sm:w-40"
              />
            ) : (
              <span className={rowLabel}>
                {(() => {
                  const Icon = fieldIcon(f.label);
                  return Icon && <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />;
                })()}
                <span className="truncate">{f.label}</span>
              </span>
            )}
            <div className="relative min-w-0 flex-1">
              <Input
                data-value
                value={f.value}
                onChange={(e) => update(f.key, { value: e.target.value })}
                placeholder={(!f.custom && preset?.placeholder) || "Value"}
                maxLength={500}
                aria-label={`${f.label || "Field"} value`}
                type={f.secret && !cssMasking ? "password" : "text"}
                autoComplete="off"
                data-1p-ignore
                data-lpignore="true"
                className={cn("h-12 pr-11 text-base", f.secret && "font-mono [-webkit-text-security:disc]")}
              />
              <button
                type="button"
                onClick={() => update(f.key, { secret: !f.secret })}
                aria-pressed={f.secret}
                aria-label={f.secret ? `Show ${f.label || "value"}` : `Hide ${f.label || "value"}`}
                title={f.secret ? "Sensitive: masked here and on the card until revealed" : "Mark as sensitive"}
                className="absolute top-1/2 right-2 grid size-8 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                {f.secret ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-12 shrink-0"
              aria-label={`Remove ${f.label || "field"}`}
              onClick={() => remove(f.key)}
            >
              <X />
            </Button>
          </div>
        );
      })}

      <div className="flex flex-wrap gap-2 pt-1">
        {!showExpiry && (
          <Button type="button" variant="outline" size="sm" className="rounded-full font-semibold" onClick={() => onShowExpiryChange(true)}>
            <CalendarClock /> Expiry
          </Button>
        )}
        {fields.length < 20 && (
          <>
            {presets.map((p) => {
              const Icon = fieldIcon(p.label) ?? Plus;
              return (
              <Button
                key={p.label}
                type="button"
                variant="outline"
                size="sm"
                className="rounded-full font-semibold"
                onClick={() => add({ label: p.label, value: "", secret: !!p.secret, custom: false })}
              >
                <Icon /> {p.label}
              </Button>
              );
            })}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="rounded-full font-semibold"
              onClick={() => add({ label: "", value: "", secret: false, custom: true })}
            >
              <Plus /> Custom field
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
