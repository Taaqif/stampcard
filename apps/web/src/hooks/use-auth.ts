import type { ServerInfo, User, UserPreferences } from "@stampcard/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";

export function useServerInfo() {
  return useQuery({ queryKey: ["server-info"], queryFn: () => api<ServerInfo>("/server-info"), staleTime: 60_000 });
}

export function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      try {
        return (await api<{ user: User }>("/auth/me")).user;
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null;
        throw e;
      }
    },
    staleTime: 5 * 60_000,
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return async () => {
    await api("/auth/logout", { method: "POST" }).catch(() => {});
    qc.clear();
    window.location.assign("/login");
  };
}

/** Save a UI preference to the account (optimistic, so the UI switches instantly). */
export function useUpdatePreferences() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (patch: Partial<UserPreferences>) =>
      (await api<{ user: User }>("/auth/me/preferences", { method: "PATCH", body: patch })).user,
    onMutate: (patch) => {
      const prev = qc.getQueryData<User | null>(["me"]);
      if (prev) qc.setQueryData<User>(["me"], { ...prev, preferences: { ...prev.preferences, ...patch } });
      return { prev };
    },
    onError: (_e, _p, ctx) => ctx?.prev && qc.setQueryData(["me"], ctx.prev),
    onSuccess: (user) => qc.setQueryData(["me"], user),
  });
}
