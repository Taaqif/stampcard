/** iOS home-screen widgets (WidgetKit). Built by @bacons/apple-targets during `expo prebuild`. */
const path = require("node:path");
/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = () => ({
  type: "widget",
  name: "StampCardWidget",
  displayName: "Stamp Card",
  deploymentTarget: "17.0",
  colors: {
    $accent: { color: "#F27655", darkColor: "#F27655" },
    $widgetBackground: { color: "#FFFFFF", darkColor: "#171717" },
  },
  // The stamp mark in the barcode panel's corner, as on Android (assets/brand, from packages/shared/src/stamp.mjs).
  images: {
    stamp: path.join(__dirname, "../../../../assets/brand/png/mark-on-light-128.png"),
  },
  entitlements: {
    "com.apple.security.application-groups": ["group.io.github.taaqif.stampcard"],
  },
});
