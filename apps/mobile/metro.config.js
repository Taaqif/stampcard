// Expo's defaults, plus inline requires: modules load when first used instead of all at start-up. A widget tap
// with the app closed starts the JS runtime just to redraw the widget, so it shouldn't evaluate the whole app first.
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
const getTransformOptions = config.transformer.getTransformOptions;
config.transformer.getTransformOptions = async (...args) => {
  const options = await getTransformOptions(...args);
  return { ...options, transform: { ...options.transform, inlineRequires: true } };
};

module.exports = config;
