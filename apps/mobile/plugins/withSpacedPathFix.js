// iOS: two build scripts use unquoted paths, so local builds fail when the
// project folder has a space in it ("attention span"): expo-constants' script
// in the Pods project, and the app's "Bundle React Native code and images".
// This quotes both. EAS cloud builds don't need it, but it does no harm there.
const { withPodfile, withXcodeProject } = require("expo/config-plugins");

const MARKER = "# withSpacedPathFix";
const FIX = `
    ${MARKER}
    installer.pods_project.targets.each do |target|
      next unless target.name == 'EXConstants'
      target.shell_script_build_phases.each do |phase|
        next if phase.shell_script.include?('\\\\"$PODS_TARGET_SRCROOT')
        phase.shell_script = phase.shell_script.gsub(
          '$PODS_TARGET_SRCROOT/../scripts/get-app-config-ios.sh'
        ) { |path| '\\\\"' + path + '\\\\"' }
      end
    end
`;

// `"$NODE_BINARY" --print "…react-native-xcode.sh"` → "$("$NODE_BINARY" …)"
const UNQUOTED_BUNDLE =
  /`(\\"\$NODE_BINARY\\" --print [^`]*react-native-xcode\.sh'\\")`/;

function withQuotedBundleScript(config) {
  return withXcodeProject(config, (config) => {
    const phases = config.modResults.hash.project.objects.PBXShellScriptBuildPhase ?? {};
    for (const phase of Object.values(phases)) {
      if (typeof phase?.shellScript !== "string") continue;
      phase.shellScript = phase.shellScript.replace(UNQUOTED_BUNDLE, '\\"$($1)\\"');
    }
    return config;
  });
}

module.exports = function withSpacedPathFix(config) {
  config = withQuotedBundleScript(config);
  return withPodfile(config, (config) => {
    const podfile = config.modResults.contents;
    if (!podfile.includes(MARKER)) {
      config.modResults.contents = podfile.replace(
        /post_install do \|installer\|\n/,
        (hook) => hook + FIX,
      );
    }
    return config;
  });
};
