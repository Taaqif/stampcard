import { CalendarDays } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatDay, parseDate, toIsoDate } from "@/lib/expiry";
import { cn } from "@/lib/utils";

export function ExpiryPicker({
  value,
  onChange,
  defaultOpen = false,
}: {
  value: string | null;
  onChange: (v: string | null) => void;
  /** Open the calendar straight away (e.g. right after "+ Expiry"). */
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const thisYear = new Date().getFullYear();
  return (
    <div>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            id="expiry"
            type="button"
            variant="outline"
            className={cn("h-12 w-full justify-start gap-3 px-4 text-base font-normal", !value && "text-muted-foreground")}
          >
            <CalendarDays className="size-4" />
            {value ? formatDay(value) : "No expiry"}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="start">
          <Calendar
            mode="single"
            captionLayout="dropdown"
            selected={value ? parseDate(value) : undefined}
            defaultMonth={value ? parseDate(value) : undefined}
            startMonth={new Date(thisYear - 10, 0)}
            endMonth={new Date(thisYear + 20, 11)}
            onSelect={(d) => {
              onChange(d ? toIsoDate(d) : null);
              setOpen(false);
            }}
          />
        </PopoverContent>
      </Popover>
    </div>
  );
}
