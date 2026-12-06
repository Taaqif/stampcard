import type { ServerInfo, User, UserPreferences } from "@stampcard/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, ApiError, errorMessage } from "@/lib/api";
import { clearOfflineData } from "@/lib/offline";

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
    await clearOfflineData(); // don't leave cards (PINs…) cached on this device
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
    onError: (e, _p, ctx) => {
      if (ctx?.prev) qc.setQueryData(["me"], ctx.prev);
      toast.error(errorMessage(e));
    },
    onSuccess: (user) => qc.setQueryData(["me"], user),
  });
}
