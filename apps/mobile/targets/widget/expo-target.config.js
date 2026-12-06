/** iOS home-screen widgets (WidgetKit). Built by @bacons/apple-targets during `expo prebuild`. */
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
  entitlements: {
    "com.apple.security.application-groups": ["group.io.github.taaqif.stampcard"],
  },
});
