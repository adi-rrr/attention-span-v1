// iOS: expo-share-intent builds the share extension target (app group,
// entitlements, Info.plist). This swaps in our own controller, which saves in
// the background instead of opening the app, and names the share sheet entry
// after the app. Runs last, after expo-share-intent has written its files.
const fs = require("node:fs");
const path = require("node:path");
const plist = require("@expo/plist").default;
const { withFinalizedMod } = require("expo/config-plugins");

const EXTENSION = "ShareExtension";
const CONTROLLER = path.join(
  __dirname,
  "..",
  "modules",
  "share-receiver",
  "ios-extension",
  "ShareViewController.swift",
);

module.exports = function withBackgroundShareExtension(config) {
  return withFinalizedMod(config, [
    "ios",
    async (config) => {
      const folder = path.join(config.modRequest.platformProjectRoot, EXTENSION);
      if (!fs.existsSync(folder)) {
        throw new Error(
          "[withBackgroundShareExtension] no ios/ShareExtension: list expo-share-intent before this plugin.",
        );
      }
      fs.copyFileSync(CONTROLLER, path.join(folder, "ShareViewController.swift"));

      const infoPath = path.join(folder, `${EXTENSION}-Info.plist`);
      const info = plist.parse(fs.readFileSync(infoPath, "utf8"));
      info.CFBundleDisplayName = config.name;
      fs.writeFileSync(infoPath, plist.build(info));
      return config;
    },
  ]);
};
