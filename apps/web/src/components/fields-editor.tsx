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

/** Each detail: label (with its icon) and its actions on one line, the value under it at full width. */
const group = "space-y-2 rounded-2xl border p-2.5";
const rowLabel = "flex h-10 min-w-0 flex-1 items-center gap-2 px-1.5 text-sm font-semibold";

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
        <div className={group}>
          <div className="flex items-center gap-1">
            <span className={rowLabel}>
              <CalendarClock className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              Expiry
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-10 shrink-0"
              aria-label="Remove expiry"
              onClick={() => {
                onExpiresOnChange(null);
                onShowExpiryChange(false);
              }}
            >
              <X />
            </Button>
          </div>
          <ExpiryPicker value={expiresOn} onChange={onExpiresOnChange} defaultOpen={!expiresOn} />
        </div>
      )}

      {fields.map((f) => {
        const preset = FIELD_PRESETS.find((p) => p.label === f.label);
        return (
          <div key={f.key} data-row={f.key} className={group}>
            <div className="flex items-center gap-1">
              {f.custom ? (
                <Input
                  data-label
                  value={f.label}
                  onChange={(e) => update(f.key, { label: e.target.value })}
                  placeholder="Label"
                  maxLength={40}
                  aria-label="Field label"
                  className="h-10 min-w-0 flex-1 font-semibold"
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
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-10 shrink-0 text-muted-foreground"
                onClick={() => update(f.key, { secret: !f.secret })}
                aria-pressed={f.secret}
                aria-label={f.secret ? `Show ${f.label || "value"}` : `Hide ${f.label || "value"}`}
                title={f.secret ? "Sensitive: masked here and on the card until revealed" : "Mark as sensitive"}
              >
                {f.secret ? <EyeOff /> : <Eye />}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-10 shrink-0"
                aria-label={`Remove ${f.label || "field"}`}
                onClick={() => remove(f.key)}
              >
                <X />
              </Button>
            </div>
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
              className={cn("h-12 text-base", f.secret && "font-mono [-webkit-text-security:disc]")}
            />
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
