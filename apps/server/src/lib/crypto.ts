import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { env } from "../env";

/**
 * Optional encryption at rest (ENCRYPTION_KEY) for values the server must be able to read back, like public link
 * tokens. AES-256-GCM; stored as `enc:v1:<base64 iv|tag|ciphertext>`. Without a key, values are stored as they are.
 */
const PREFIX = "enc:v1:";
const key = env.ENCRYPTION_KEY ? createHash("sha256").update(`stampcard:${env.ENCRYPTION_KEY}`).digest() : null;

export function seal(value: string): string {
  if (!key) return value;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return PREFIX + Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}

/** The value back, or null when it can't be read (encrypted with another key, or the key was removed). */
export function unseal(stored: string): string | null {
  if (!stored.startsWith(PREFIX)) return stored;
  if (!key) return null;
  try {
    const raw = Buffer.from(stored.slice(PREFIX.length), "base64");
    const decipher = createDecipheriv("aes-256-gcm", key, raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
