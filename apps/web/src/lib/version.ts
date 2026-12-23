import { REPO_URL } from "@stampcard/shared";
import { useServerInfo } from "@/hooks/use-auth";

export { REPO_URL };

/** The web app's own version. It can lag the server's while an installed copy waits for its update. */
export const WEB_VERSION = __APP_VERSION__;

/** "1.2.3", or "App 1.2.3 · Server 1.2.4" when the two differ. */
export function useVersionLabel(): string {
  const server = useServerInfo().data?.version;
  if (!server || server === WEB_VERSION) return `Stamp Card ${WEB_VERSION}`;
  return `App ${WEB_VERSION} · Server ${server}`;
}
