import type { LatestRelease } from "@stampcard/shared";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useMe } from "@/hooks/use-auth";

type UpdateStatus = { enabled: boolean; current: string; latest: LatestRelease | null; available: boolean };

/** A newer release on GitHub, for admins only (the server does the looking, at most every few hours). */
export function useUpdate(): LatestRelease | null {
  const admin = useMe().data?.role === "admin";
  const { data } = useQuery({
    queryKey: ["admin", "update"],
    queryFn: () => api<UpdateStatus>("/admin/update"),
    enabled: admin,
    staleTime: 6 * 60 * 60 * 1000,
    retry: false,
  });
  return data?.available ? data.latest : null;
}
