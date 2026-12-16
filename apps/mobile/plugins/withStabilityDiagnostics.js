const { withDangerousMod } = require("expo/config-plugins");
const { installStabilityNative } = require("./installStabilityNative");

/** Keeps process-exit diagnostics in the Android project across prebuild. */
function withStabilityDiagnostics(config) {
  return withDangerousMod(config, [
    "android",
    (modConfig) => {
      installStabilityNative(modConfig.modRequest.platformProjectRoot);
      return modConfig;
    },
  ]);
}

module.exports = withStabilityDiagnostics;
