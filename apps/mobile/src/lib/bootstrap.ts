import { AppState } from "react-native";
import { onCardsChanged, sweepLogoFiles } from "./cards";
import { migrate } from "./db";
import { scheduleSync, syncNow } from "./sync";
import { checkForUpdate } from "./updates";
import { refreshWidgets } from "@/widgets/refresh";

let started = false;

/** One-time app start-up: database ready, side effects of card changes, sync when the app comes forward. */
export function bootstrap() {
  if (started) return;
  started = true;
  migrate();
  sweepLogoFiles();
  onCardsChanged((reason) => {
    if (reason === "local") scheduleSync();
    refreshWidgets();
  });
  // Redraw widgets on launch and when the app comes forward too: picks up new widget code or styles after an
  // update (or a dev reload), and keeps them current even if a change happened while the app was closed.
  AppState.addEventListener("change", (s) => {
    if (s === "active") {
      void syncNow();
      refreshWidgets();
      void checkForUpdate();
    }
  });
  void syncNow();
  void checkForUpdate();
  refreshWidgets();
}
