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
  const el = document.createElement("textarea");
  el.value = text;
  el.setAttribute("readonly", "");
  el.style.cssText = "position:fixed;opacity:0;pointer-events:none";
  document.body.appendChild(el);
  el.select();
  const ok = document.execCommand("copy");
  el.remove();
  if (!ok) throw new Error("copy failed");
}
