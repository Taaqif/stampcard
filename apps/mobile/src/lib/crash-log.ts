import { kvGet, kvSet } from "./db";
import { appVersion } from "./updates";

/**
 * The last JavaScript error that reached the top (a crash, or an error that left the app frozen), kept on the phone
 * so it can be copied from Settings: there's no other way to see it without a computer. Errors in Android itself
 * (native crashes) don't pass through here.
 */
export type CrashLog = { at: string; version: string; fatal: boolean; message: string; stack: string };

const KEY = "crash:last";

export function installCrashLog() {
  const g = globalThis as unknown as {
    ErrorUtils?: { getGlobalHandler(): (e: unknown, fatal?: boolean) => void; setGlobalHandler(h: (e: unknown, fatal?: boolean) => void): void };
  };
  const eu = g.ErrorUtils;
  if (!eu) return;
  const previous = eu.getGlobalHandler();
  eu.setGlobalHandler((e, fatal) => {
    try {
      const err = e instanceof Error ? e : new Error(String(e));
      const log: CrashLog = {
        at: new Date().toISOString(),
        version: appVersion,
        fatal: !!fatal,
        message: err.message.slice(0, 1000),
        stack: (err.stack ?? "").slice(0, 6000),
      };
      kvSet(KEY, JSON.stringify(log));
    } catch {
      /* never let logging get in the way */
    }
    previous(e, fatal);
  });
}

export function lastCrash(): CrashLog | null {
  try {
    const raw = kvGet(KEY);
    return raw ? (JSON.parse(raw) as CrashLog) : null;
  } catch {
    return null;
  }
}

export const clearCrash = () => kvSet(KEY, null);

export const crashText = (c: CrashLog) => `Stamp Card ${c.version} · ${c.at} · ${c.fatal ? "fatal" : "error"}\n${c.message}\n\n${c.stack}`;
