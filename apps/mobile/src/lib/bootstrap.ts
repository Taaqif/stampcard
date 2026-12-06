import { AppState } from "react-native";
import { onCardsChanged } from "./cards";
import { migrate } from "./db";
import { scheduleSync, syncNow } from "./sync";
import { refreshWidgets } from "@/widgets/refresh";

let started = false;

/** One-time app start-up: database ready, side effects of card changes, sync when the app comes forward. */
export function bootstrap() {
  if (started) return;
  started = true;
  migrate();
  onCardsChanged((reason) => {
    if (reason === "local") scheduleSync();
    refreshWidgets();
  });
  AppState.addEventListener("change", (s) => {
    if (s === "active") void syncNow();
  });
  void syncNow();
}
