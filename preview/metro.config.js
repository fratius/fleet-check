// Only the preview build uses this (preview/preview.mjs points EXPO_OVERRIDE_METRO_CONFIG here): the app is built as
// it is, with Firebase swapped for the in-memory stand-ins in preview/fakes. No app code, and no real build, changes.
const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(path.resolve(__dirname, '..'));
const FAKES = ['app', 'auth', 'firestore', 'functions', 'storage'];
const next = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const fake = FAKES.find((f) => moduleName === `firebase/${f}`);
  if (fake) return { type: 'sourceFile', filePath: path.join(__dirname, 'fakes', `${fake}.js`) };
  return (next || context.resolveRequest)(context, moduleName, platform);
};
module.exports = config;
