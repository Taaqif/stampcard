import { File, Paths } from "expo-file-system";
import { kvGet, kvSet } from "./db";
import { appVersion } from "./updates";

/**
 * The last error that took the app down or left it frozen, kept on the phone so it can be copied from Settings →
 * Debug: there's no other way to see it without a computer. Two sources:
 * - JavaScript errors that reach the top (caught here, kept in the kv table);
 * - native (Java/Kotlin) crashes, written to <documents>/crash/native.txt by the handler that
 *   plugins/with-native-crash-log.js adds to MainApplication (Android).
 * Crashes deep in C++ (Hermes, the renderer) can't be caught either way.
 */
export type CrashLog = { at: string; version: string; fatal: boolean; native?: boolean; message: string; stack: string };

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

const nativeFile = () => new File(Paths.document, "crash", "native.txt");

/** The native crash file: "<ms since epoch>\n<thread>\n<stack trace>". */
function nativeCrash(): CrashLog | null {
  try {
    const f = nativeFile();
    if (!f.exists) return null;
    const [ms, thread, ...rest] = f.textSync().split("\n");
    const stack = rest.join("\n");
    return {
      at: new Date(Number(ms) || 0).toISOString(),
      // Written before this run started: the version is this app's, as updates replace the whole app.
      version: appVersion,
      fatal: true,
      native: true,
      message: `${stack.split("\n")[0] ?? "Native crash"}${thread ? ` (thread ${thread})` : ""}`.slice(0, 1000),
      stack,
    };
  } catch {
    return null;
  }
}

function jsCrash(): CrashLog | null {
  try {
    const raw = kvGet(KEY);
    return raw ? (JSON.parse(raw) as CrashLog) : null;
  } catch {
    return null;
  }
}

/** The most recent of the two. */
export function lastCrash(): CrashLog | null {
  const all = [jsCrash(), nativeCrash()].filter((c): c is CrashLog => !!c);
  return all.sort((a, b) => b.at.localeCompare(a.at))[0] ?? null;
}

export function clearCrash() {
  kvSet(KEY, null);
  try {
    const f = nativeFile();
    if (f.exists) f.delete();
  } catch {
    /* gone already */
  }
}

export const crashText = (c: CrashLog) =>
  `Stamp Card ${c.version} · ${c.at} · ${c.native ? "native crash" : c.fatal ? "fatal" : "error"}\n${c.message}\n\n${c.stack}`;
