import type { Card, CardInput, CardPatch } from "@stampcard/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

export function useCards() {
  return useQuery({
    queryKey: ["cards"],
    queryFn: async () => (await api<{ cards: Card[] }>("/cards")).cards,
  });
}

export function useCard(id: string | undefined) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: ["cards", id],
    enabled: !!id,
    queryFn: async () => (await api<{ card: Card }>(`/cards/${id}`)).card,
    // Render instantly from the list cache when we have it.
    initialData: () => qc.getQueryData<Card[]>(["cards"])?.find((c) => c.id === id),
  });
}

function useInvalidate() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ["cards"] });
}

export function useCreateCard() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (input: CardInput) => (await api<{ card: Card }>("/cards", { method: "POST", body: input })).card,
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
