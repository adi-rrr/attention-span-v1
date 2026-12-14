// Android: sign release builds with the Intent upload key instead of the
// debug key, so every APK (and later the Play upload) carries the same
// signature and installs over the last one. The key and its passwords live
// outside the repo, in ~/.gradle/gradle.properties (INTENT_UPLOAD_*); the
// keystore itself is in ~/.intent-keys. Without them, release falls back to
// the debug key as before.
const { withAppBuildGradle } = require("expo/config-plugins");

const MARKER = "// withReleaseSigning";

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (config) => {
    let g = config.modResults.contents;
    if (g.includes(MARKER)) return config;
    g = g.replace(
      /signingConfigs \{\n/,
      `signingConfigs {
        ${MARKER}
        if (project.hasProperty('INTENT_UPLOAD_STORE_FILE')) {
            release {
                storeFile file(INTENT_UPLOAD_STORE_FILE)
                storePassword INTENT_UPLOAD_STORE_PASSWORD
                keyAlias INTENT_UPLOAD_KEY_ALIAS
                keyPassword INTENT_UPLOAD_KEY_PASSWORD
            }
        }
`,
    );
    g = g.replace(
      /(release \{[^{}]*?)signingConfig signingConfigs\.debug/,
      "$1signingConfig project.hasProperty('INTENT_UPLOAD_STORE_FILE') ? signingConfigs.release : signingConfigs.debug",
    );
    config.modResults.contents = g;
    return config;
  });
};
