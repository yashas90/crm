const fs = require("node:fs");
const path = require("node:path");

const SOURCE_DIR = path.join(__dirname, "android-stability");
const FILES = ["StabilityLifecycle.kt", "StabilityModule.kt", "StabilityPackage.kt"];

/**
 * Copies the stability native module into a generated Android project and
 * registers it once. Safe to run on every local release build.
 */
function installStabilityNative(androidRoot) {
  const srcDir = path.join(androidRoot, "app/src/main/java/com/propninja/crm");
  fs.mkdirSync(srcDir, { recursive: true });
  for (const file of FILES) {
    fs.copyFileSync(path.join(SOURCE_DIR, file), path.join(srcDir, file));
  }

  const mainAppPath = path.join(srcDir, "MainApplication.kt");
  if (!fs.existsSync(mainAppPath)) return;
  let src = fs.readFileSync(mainAppPath, "utf8");
  if (!src.includes("packages.add(StabilityPackage())")) {
    if (src.includes("packages.add(CallLogPackage())")) {
      src = src.replace(
        "packages.add(CallLogPackage())",
        "packages.add(CallLogPackage())\n            packages.add(StabilityPackage())",
      );
    } else {
      src = src.replace(
        "val packages = PackageList(this).packages",
        "val packages = PackageList(this).packages\n            packages.add(StabilityPackage())",
      );
    }
  }
  if (!src.includes("StabilityLifecycle.install")) {
    src = src.replace("super.onCreate()", "super.onCreate()\n    StabilityLifecycle.install(this)");
  }
  fs.writeFileSync(mainAppPath, src, "utf8");
}

module.exports = { installStabilityNative };
