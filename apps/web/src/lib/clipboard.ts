import { toast } from "sonner";

/**
 * Copy with feedback. navigator.clipboard only exists on secure origins (https / localhost), and self-hosted
 * instances are often reached over plain http on a LAN, so fall back to the legacy execCommand path.
 */
export async function copyText(text: string, what: string) {
  try {
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
    else legacyCopy(text);
    toast.success(`${what} copied`);
  } catch {
    try {
      legacyCopy(text);
      toast.success(`${what} copied`);
    } catch {
      toast.error(`Couldn't copy — select the ${what.toLowerCase()} and copy it manually`);
    }
  }
}

function legacyCopy(text: string) {
  // Inside the open dialog or sheet, if any: their focus trap pulls focus back out of anything placed outside,
  // which left nothing selected (and nothing copied) when copying from a sheet.
  const host = document.activeElement?.closest<HTMLElement>('[role="dialog"]') ?? document.body;
  const el = document.createElement("textarea");
  el.value = text;
  el.setAttribute("readonly", "");
  el.style.cssText = "position:fixed;top:0;left:0;opacity:0;pointer-events:none";
  host.appendChild(el);
  const prev = document.activeElement as HTMLElement | null;
  el.focus();
  el.select();
  el.setSelectionRange(0, text.length); // iOS
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } finally {
    el.remove();
    prev?.focus?.();
  }
  if (!ok) throw new Error("copy failed");
}
