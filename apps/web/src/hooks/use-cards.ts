import { useEffect } from "react";
import { warmLogos } from "@/lib/offline";
import type { Card, CardInput, CardPatch } from "@stampcard/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

const fetchCards = async () => (await api<{ cards: Card[] }>("/cards")).cards;

export function useCards() {
  const q = useQuery({
    queryKey: ["cards"],
    queryFn: fetchCards,
  });
  // Every logo into the offline cache, not only the ones already shown.
  useEffect(() => {
    if (q.data) warmLogos(q.data);
  }, [q.data]);
  return q;
}

/**
 * One card. Prefers its own (fresh) query but falls back to the card from the list: that renders instantly, and
 * keeps working offline, where the list is restored from the device cache but a never-fetched card isn't.
 */
export function useCard(id: string | undefined) {
  const one = useQuery({
    queryKey: ["cards", id],
    enabled: !!id,
    queryFn: async () => (await api<{ card: Card }>(`/cards/${id}`)).card,
  });
  const fromList = useQuery({
    queryKey: ["cards"],
    queryFn: fetchCards,
    enabled: false, // read-only view of the list cache; the wallet owns fetching it
    select: (cards) => cards.find((c) => c.id === id),
  });
  const data = one.data ?? fromList.data;
  return {
    data,
    isPending: !data && one.isPending,
    // An error only matters when there's nothing to show (offline refetches fail but the card is still known).
    error: data ? null : one.error,
  };
}

function useInvalidate() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ["cards"] });
}

export function useCreateCard() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (input: Omit<CardInput, "archived"> & { archived?: boolean }) =>
      (await api<{ card: Card }>("/cards", { method: "POST", body: input })).card,
    onSuccess: invalidate,
  });
}

export function useUpdateCard(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (patch: CardPatch) =>
      (await api<{ card: Card }>(`/cards/${id}`, { method: "PATCH", body: patch })).card,
    onMutate: async (patch) => {
      // Optimistic favourite toggles feel much snappier.
      await qc.cancelQueries({ queryKey: ["cards"] });
      const prev = qc.getQueryData<Card[]>(["cards"]);
      const prevOne = qc.getQueryData<Card>(["cards", id]);
      if (prev)
        qc.setQueryData<Card[]>(
          ["cards"],
          prev.map((c) => (c.id === id ? { ...c, ...patch } : c)),
        );
      // The open card reads its own query; patch it too so edits made there show instantly.
      if (prevOne) qc.setQueryData<Card>(["cards", id], { ...prevOne, ...patch } as Card);
      return { prev, prevOne };
    },
    onError: (_e, _p, ctx) => {
      if (ctx?.prev) qc.setQueryData(["cards"], ctx.prev);
      if (ctx?.prevOne) qc.setQueryData(["cards", id], ctx.prevOne);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["cards"] }),
  });
}

export function useDeleteCard() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => api(`/cards/${id}`, { method: "DELETE" }),
    onSuccess: invalidate,
  });
}

/**
 * Upload or remove a card's logo, then put the returned card straight into the caches. The logo URL is versioned
 * by updatedAt (and browser-cached), so the card page must see the post-upload updatedAt or it keeps the old image.
 */
export function useSaveLogo() {
  const qc = useQueryClient();
  return async (id: string, logo: { file: File | null; changed: boolean }) => {
    if (!logo.changed) return;
    const { card } = logo.file
      ? await api<{ card: Card }>(`/cards/${id}/logo`, {
          method: "PUT",
          body: logo.file,
          headers: { "content-type": logo.file.type },
        })
      : await api<{ card: Card }>(`/cards/${id}/logo`, { method: "DELETE" });
    qc.setQueryData<Card>(["cards", id], card);
    qc.setQueryData<Card[]>(["cards"], (list) => list?.map((c) => (c.id === id ? card : c)));
    await qc.invalidateQueries({ queryKey: ["cards"] });
  };
}
