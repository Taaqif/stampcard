export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Called when the server says the session is gone (expired, revoked, signed out elsewhere). */
let onUnauthorized: (() => void) | undefined;
export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn;
}

type Options = Omit<RequestInit, "body"> & { body?: unknown; raw?: boolean };

/** status 0: the request never reached the server (offline / network down). */
export const OFFLINE_MESSAGE = "You're offline. This needs a connection to your server.";
export const isOfflineError = (e: unknown) => e instanceof ApiError && e.status === 0;

export async function api<T = unknown>(path: string, opts: Options = {}): Promise<T> {
  const { body, raw, headers, ...rest } = opts;
  const isForm = body instanceof FormData || body instanceof Blob;
  const method = (rest.method ?? "GET").toUpperCase();
  // Don't even try a write while the device knows it's offline: fail fast with a clear message.
  if (method !== "GET" && !navigator.onLine) throw new ApiError(0, OFFLINE_MESSAGE);
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      credentials: "same-origin",
      ...rest,
      headers: {
        ...(body !== undefined && !isForm ? { "content-type": "application/json" } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : isForm ? (body as BodyInit) : JSON.stringify(body),
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new ApiError(0, OFFLINE_MESSAGE); // fetch only rejects on network failure
  }
  if (!res.ok) {
    let message = res.statusText || "Request failed";
    try {
      const data = (await res.json()) as { error?: string };
      if (data.error) message = data.error;
    } catch {
      /* not JSON */
    }
    // Login attempts legitimately return 401; anything else means our session is dead.
    if (res.status === 401 && !path.startsWith("/auth/login")) onUnauthorized?.();
    throw new ApiError(res.status, message);
  }
  if (raw) return res as unknown as T;
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong");
