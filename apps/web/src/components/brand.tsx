import { cn } from "@/lib/utils";

export function BrandMark({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <span className="grid size-9 place-items-center rounded-xl bg-foreground text-background">
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
          <rect x="3" y="5" width="18" height="14" rx="3" />
          <path d="M7 9v6M10 9v6M13 9v6M16 9v6" />
        </svg>
      </span>
      <span className="text-xl font-black tracking-tight">Stamp Card</span>
    </div>
  );
}
