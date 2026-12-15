import dns, { type LookupAddress } from "node:dns";
import http from "node:http";
import https from "node:https";
import net, { BlockList } from "node:net";

/**
 * Minimal fetch for user-supplied URLs (SSRF-hardened):
 * - http/https on default ports only
 * - every resolved address is checked at connect time (custom `lookup`), so DNS rebinding
 *   can't slip a private address in after validation
 * - redirects re-validated hop by hop, size and time capped
 */

const blocked = new BlockList();
for (const [net4, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const)
  blocked.addSubnet(net4, prefix, "ipv4");
for (const [net6, prefix] of [
  ["::", 128],
  ["::1", 128],
  ["64:ff9b::", 96],
  ["100::", 64],
  ["2001:db8::", 32],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
] as const)
  blocked.addSubnet(net6, prefix, "ipv6");

export function isPublicAddress(address: string): boolean {
  const family = net.isIP(address);
  if (family === 4) return !blocked.check(address, "ipv4");
  if (family === 6) {
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
    if (mapped) return !blocked.check(mapped[1]!, "ipv4");
    return !blocked.check(address, "ipv6");
  }
  return false;
}

export class SafeFetchError extends Error {}

const safeLookup: net.LookupFunction = (hostname, options, callback) => {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return (callback as (e: Error) => void)(err);
    const list = addresses as LookupAddress[];
    const bad = list.find((a) => !isPublicAddress(a.address));
    if (bad || list.length === 0) {
      return (callback as (e: Error) => void)(new SafeFetchError("That address isn't reachable from this server"));
    }
    if ((options as dns.LookupOptions).all) return (callback as (e: null, a: LookupAddress[]) => void)(null, list);
    (callback as (e: null, a: string, f: number) => void)(null, list[0]!.address, list[0]!.family);
  });
};

export function validateUrl(raw: string | URL): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new SafeFetchError("Invalid URL");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new SafeFetchError("Only http and https URLs are allowed");
  if (url.port && url.port !== "80" && url.port !== "443") throw new SafeFetchError("Only standard ports are allowed");
  if (url.username || url.password) throw new SafeFetchError("URLs with credentials aren't allowed");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  // IP literals skip DNS lookup, so check them here.
  if (net.isIP(host) && !isPublicAddress(host)) throw new SafeFetchError("That address isn't reachable from this server");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new SafeFetchError("That address isn't reachable from this server");
  }
  return url;
}

export type SafeResponse = { url: URL; status: number; contentType: string; body: Buffer };

export async function safeFetch(
  input: string | URL,
  opts: { maxBytes: number; timeoutMs?: number; maxRedirects?: number; accept?: string; truncate?: boolean },
): Promise<SafeResponse> {
  let url = validateUrl(input);
  const deadline = Date.now() + (opts.timeoutMs ?? 8000);
  for (let hop = 0; hop <= (opts.maxRedirects ?? 4); hop++) {
    const res = await requestOnce(url, opts, deadline);
    if (res.status >= 300 && res.status < 400 && res.location) {
      url = validateUrl(new URL(res.location, url));
      continue;
    }
    return { url, status: res.status, contentType: res.contentType, body: res.body };
  }
  throw new SafeFetchError("Too many redirects");
}

/**
 * `truncate`: a response bigger than `maxBytes` is cut off there and returned, instead of failing. For web pages,
 * whose useful part (the <head>) comes first.
 */
function requestOnce(url: URL, opts: { maxBytes: number; accept?: string; truncate?: boolean }, deadline: number) {
  return new Promise<{ status: number; contentType: string; body: Buffer; location?: string }>((resolve, reject) => {
    const remaining = deadline - Date.now();
    if (remaining <= 0) return reject(new SafeFetchError("Timed out"));
    const lib = url.protocol === "https:" ? https : http;
    const req = lib.request(
      url,
      {
        method: "GET",
        lookup: safeLookup,
        timeout: remaining,
        headers: {
          "user-agent": "Mozilla/5.0 (compatible; StampCard/1.0; +self-hosted logo lookup)",
          accept: opts.accept ?? "*/*",
          "accept-encoding": "identity",
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const location = res.headers.location;
        if (status >= 300 && status < 400 && location) {
          res.resume();
          return resolve({ status, contentType: "", body: Buffer.alloc(0), location });
        }
        const declared = Number(res.headers["content-length"] ?? 0);
        if (declared > opts.maxBytes && !opts.truncate) {
          res.destroy();
          return reject(new SafeFetchError("Response too large"));
        }
        const contentType = String(res.headers["content-type"] ?? "");
        const chunks: Buffer[] = [];
        let size = 0;
        let done = false;
        res.on("data", (chunk: Buffer) => {
          if (done) return;
          size += chunk.length;
          if (size <= opts.maxBytes) return void chunks.push(chunk);
          done = true;
          res.destroy();
          if (!opts.truncate) return reject(new SafeFetchError("Response too large"));
          chunks.push(chunk.subarray(0, chunk.length - (size - opts.maxBytes)));
          resolve({ status, contentType, body: Buffer.concat(chunks) });
        });
        res.on("end", () => {
          if (!done) resolve({ status, contentType, body: Buffer.concat(chunks) });
        });
        res.on("error", reject);
      },
    );
    req.on("timeout", () => req.destroy(new SafeFetchError("Timed out")));
    req.on("error", (e) => reject(e instanceof SafeFetchError ? e : new SafeFetchError(`Couldn't reach ${url.hostname}`)));
    req.end();
  });
}
