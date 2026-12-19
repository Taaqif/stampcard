import { type CardSharing, type Household, type IncomingInvite, serverCan } from "@stampcard/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { api, ApiError } from "./api";
import { getSettings, useSettings } from "./settings";
import { syncNow } from "./sync";

/**
 * Sharing lives on the server (households, invitations, who a card is shared with, public links), so unlike cards
 * these screens are online only: they read and change it there, then sync brings any cards that came or went.
 */
export function useSharingAvailable() {
  const s = useSettings();
  return !!s.server && !s.server.needsReconnect && serverCan(s.server.capabilities, "sharing");
}

export function sharingApi<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const server = getSettings().server;
  if (!server) return Promise.reject(new ApiError("Connect to a server to share cards", 0));
  return api<T>(server.url, path, { method, body });
}

/** Read something from the server, with a way to read it again and to put a fresher copy in (from a change's answer). */
export function useRemote<T>(path: string | null, opts: { refreshOnFocus?: boolean } = {}) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!path);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const reload = useCallback(async () => {
    if (!path) return;
    setLoading(true);
    try {
      const r = await sharingApi<T>(path);
      if (live.current) {
        setData(r);
        setError(null);
      }
    } catch (e) {
      if (live.current) setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      if (live.current) setLoading(false);
    }
  }, [path]);
  useEffect(() => void reload(), [reload]);
  useEffect(() => {
    if (!opts.refreshOnFocus) return;
    const sub = AppState.addEventListener("change", (st) => st === "active" && void reload());
    return () => sub.remove();
  }, [reload, opts.refreshOnFocus]);
  return { data, setData, error, loading, reload };
}

export const useHouseholds = () => useRemote<{ households: Household[] }>(useSharingAvailable() ? "/households" : null);
export const useInvites = () => useRemote<{ invites: IncomingInvite[] }>(useSharingAvailable() ? "/invites" : null, { refreshOnFocus: true });
export const useCardSharing = (cardId: string) => useRemote<{ sharing: CardSharing }>(useSharingAvailable() ? `/cards/${cardId}/sharing` : null);

/** After joining, leaving or a change in who sees a card: bring this phone's cards up to date. */
export const resync = () => void syncNow();

/**
 * The token in an invitation link as people paste it: the whole web address (…/invite/<token>), the app's own
 * link (stampcard://invite/<token>), or just the token.
 */
export function inviteToken(input: string): string | null {
  const s = input.trim();
  const m = s.match(/\/invite\/([A-Za-z0-9_-]{16,})/);
  if (m) return m[1]!;
  return /^[A-Za-z0-9_-]{16,}$/.test(s) ? s : null;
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
