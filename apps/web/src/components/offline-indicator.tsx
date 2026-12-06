import { CloudOff } from "lucide-react";
import { useOnline } from "@/lib/offline";

/** Small pill while offline, so it's clear why edits won't save. Cards keep working from the device's copy. */
export function OfflineIndicator() {
  const online = useOnline();
  if (online) return null;
  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] z-50 flex justify-center px-4"
    >
      <p className="flex items-center gap-2 rounded-full bg-neutral-900 px-4 py-2 text-sm font-bold text-white shadow-lg ring-1 ring-white/10">
        <CloudOff className="size-4" /> Offline · showing saved cards
      </p>
    </div>
  );
}
