import { Platform } from "react-native";

if (Platform.OS === "android") {
  // Home-screen widgets: drawn by a headless JS task (works with the app closed) + the "pick a card" screen.
  const { registerWidgetConfigurationScreen, registerWidgetTaskHandler } =
    require("react-native-android-widget") as typeof import("react-native-android-widget");
  registerWidgetTaskHandler(require("./src/widgets/android/task-handler").widgetTaskHandler);
  registerWidgetConfigurationScreen(require("./src/widgets/android/configure").WidgetConfigScreen);
}

import "expo-router/entry";
