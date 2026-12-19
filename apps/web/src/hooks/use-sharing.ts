import type { CardSharing, Household, IncomingInvite } from "@stampcard/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

/** The households this user is in (with members, and pending invitations where they manage). */
export function useHouseholds() {
  return useQuery({
    queryKey: ["households"],
    queryFn: async () => (await api<{ households: Household[] }>("/households")).households,
  });
}

/** Invitations waiting for this user. Checked when the app comes back into view too. */
export function useInvites() {
  return useQuery({
    queryKey: ["invites"],
    queryFn: async () => (await api<{ invites: IncomingInvite[] }>("/invites")).invites,
    refetchOnWindowFocus: true,
    staleTime: 30_000,
  });
}

/**
 * A change to households: the server answers with the new list (and, for invitations, the invite link).
 * Cards may have come or gone with it, so they're fetched again too.
 */
export function useHouseholdAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (opts: { path: string; method: string; body?: unknown }) =>
      api<{ households: Household[]; url?: string; id?: string }>(`/households${opts.path}`, { method: opts.method, body: opts.body }),
    onSuccess: (r) => {
      qc.setQueryData(["households"], r.households);
      void qc.invalidateQueries({ queryKey: ["cards"] });
    },
  });
}

/** Accept or decline an invitation (from the inbox). */
export function useAnswerInvite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, accept }: { id: string; accept: boolean }) =>
      api<{ ok: true; kind?: "household" | "card"; cardId?: string | null }>(`/invites/${id}/${accept ? "accept" : "decline"}`, { method: "POST" }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["invites"] });
      void qc.invalidateQueries({ queryKey: ["households"] });
      void qc.invalidateQueries({ queryKey: ["cards"] });
    },
  });
}

/** Who a card is shared with, and its public links (its owner only). */
export function useCardSharing(cardId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["sharing", cardId],
    enabled,
    queryFn: async () => (await api<{ sharing: CardSharing }>(`/cards/${cardId}/sharing`)).sharing,
  });
}

export function useSharingAction(cardId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (opts: { path: string; method: string; body?: unknown }) =>
      api<{ sharing: CardSharing; url?: string; id?: string }>(`/cards/${cardId}${opts.path}`, { method: opts.method, body: opts.body }),
    onSuccess: (r) => {
      qc.setQueryData(["sharing", cardId], r.sharing);
      void qc.invalidateQueries({ queryKey: ["cards"] });
    },
  });
}
