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
      if (prev) qc.setQueryData<Card[]>(["cards"], prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
      return { prev };
    },
    onError: (_e, _p, ctx) => ctx?.prev && qc.setQueryData(["cards"], ctx.prev),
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
