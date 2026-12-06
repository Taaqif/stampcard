import * as SecureStore from "expo-secure-store";

const TOKEN_KEY = "stampcard.token";

export const getToken = () => SecureStore.getItemAsync(TOKEN_KEY);
export const setToken = (token: string | null) =>
  token ? SecureStore.setItemAsync(TOKEN_KEY, token) : SecureStore.deleteItemAsync(TOKEN_KEY);

export class ApiError extends Error {
  constructor(
    message: string,
    /** HTTP status; 0 = no connection / timeout. */
    public status: number,
  ) {
    super(message);
  }
}

/** Trim, add https:// when no scheme was typed, drop trailing slashes. */
export function normalizeServerUrl(input: string) {
  let url = input.trim();
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  return url.replace(/\/+$/, "");
}

type Options = { method?: string; body?: unknown; token?: string | null; timeoutMs?: number; raw?: BodyInit };

/** JSON request to a Stamp Card server. Never hangs: everything times out, and no-connection is status 0. */
export async function api<T>(server: string, path: string, opts: Options = {}): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 15_000);
  const headers: Record<string, string> = { "X-Stampcard-Client": "app", Accept: "application/json" };
  const token = opts.token === undefined ? await getToken() : opts.token;
  if (token) headers.Authorization = `Bearer ${token}`;
  let body: BodyInit | undefined = opts.raw;
  if (opts.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(opts.body);
  }
  let res: Response;
  try {
    res = await fetch(`${server}/api${path}`, { method: opts.method ?? "GET", headers, body, signal: ctrl.signal });
  } catch {
    throw new ApiError("Can't reach the server", 0);
  } finally {
    clearTimeout(timer);
  }
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    /* not JSON */
  }
  if (!res.ok) {
    const msg = (data as { error?: string; message?: string } | null)?.error ?? (data as { message?: string } | null)?.message;
    throw new ApiError(msg || `Server error (${res.status})`, res.status);
  }
  return data as T;
}

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong");
