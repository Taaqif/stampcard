// Keep the last native (Java/Kotlin) crash on the phone, so Settings → Last error can show it after a restart.
//
// JavaScript errors are caught in src/lib/crash-log.ts, but a crash inside a native library (navigation, gestures,
// animations) never reaches JavaScript: the app just closes. This adds a default uncaught-exception handler in
// MainApplication.onCreate that writes the stack trace to <files>/crash/native.txt (expo-file-system's document
// directory) and then hands over to the previous handler, so Android still shows its crash dialog as usual.
const { withMainApplication } = require("expo/config-plugins");

const MARK = "// stampcard: native crash log";
const CODE = `
    ${MARK} (plugins/with-native-crash-log.js)
    run {
      val previous = Thread.getDefaultUncaughtExceptionHandler()
      val files = filesDir
      Thread.setDefaultUncaughtExceptionHandler { thread, error ->
        try {
          val dir = java.io.File(files, "crash")
          dir.mkdirs()
          val trace = java.io.StringWriter()
          error.printStackTrace(java.io.PrintWriter(trace))
          java.io.File(dir, "native.txt").writeText(
            System.currentTimeMillis().toString() + "\\n" + thread.name + "\\n" + trace.toString().take(16000)
          )
        } catch (ignored: Throwable) {
        }
        previous?.uncaughtException(thread, error)
      }
    }
`;

module.exports = function withNativeCrashLog(config) {
  return withMainApplication(config, (cfg) => {
    let src = cfg.modResults.contents;
    if (!src.includes(MARK)) {
      if (!/super\.onCreate\(\)\n/.test(src)) throw new Error("with-native-crash-log: super.onCreate() not found in MainApplication");
      src = src.replace(/super\.onCreate\(\)\n/, (m) => m + CODE);
    }
    cfg.modResults.contents = src;
    return cfg;
  });
};
