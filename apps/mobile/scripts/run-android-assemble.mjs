/**
 * Runs Gradle assemble with env required for Expo Metro in a pnpm monorepo.
 * BundleHermesCTask is not an Exec task, so build.gradle Exec hooks cannot set this.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

function suppressExpoCmakeRegeneration(mobileRoot) {
  const candidates = [
    path.join(mobileRoot, "node_modules", "expo-modules-core", "android", "build.gradle"),
    path.resolve(
      mobileRoot,
      "..",
      "..",
      "node_modules",
      "expo-modules-core",
      "android",
      "build.gradle",
    ),
  ];
  const gradleFile = candidates.find((candidate) => fs.existsSync(candidate));
  if (!gradleFile) return;
  const source = fs.readFileSync(gradleFile, "utf8");
  const flag = '"-DCMAKE_SUPPRESS_REGENERATION=ON"';
  if (source.includes(flag)) return;
  const withComma = '"-DUNIT_TEST=${isExpoModulesCoreTests}",';
  const withoutComma = '"-DUNIT_TEST=${isExpoModulesCoreTests}"';
  if (source.includes(withComma)) {
    fs.writeFileSync(gradleFile, source.replace(withComma, `${withComma}\n          ${flag}`));
    return;
  }
  if (source.includes(withoutComma)) {
    fs.writeFileSync(
      gradleFile,
      source.replace(withoutComma, `${withoutComma},\n          ${flag}`),
    );
    return;
  }
  throw new Error(
    "expo-modules-core CMake arguments changed; the release build patch no longer applies.",
  );
}

const variant = process.argv[2] === "release" ? "assembleRelease" : "assembleDebug";
// Source-built libraries such as libexpo-modules-core.so follow this list.
// Prebuilt AARs still ship other ABIs, so an arm64-only debug build crashes on the
// x86_64 QA emulator with "couldn't find DSO to load: libexpo-modules-core.so".
// Release stays arm64-v8a so the distributed APK does not add the emulator ABI.
const defaultArchitectures = variant === "assembleRelease" ? "arm64-v8a" : "arm64-v8a,x86_64";
const architectures = process.env.REACT_NATIVE_ARCHITECTURES?.trim() || defaultArchitectures;
const mobileRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
suppressExpoCmakeRegeneration(mobileRoot);
const patchScript = path.join(mobileRoot, "scripts", "patch-android-for-monorepo.mjs");
const patchResult = spawnSync(process.execPath, [patchScript], { stdio: "inherit" });
if ((patchResult.status ?? 1) !== 0) process.exit(patchResult.status ?? 1);
const androidRoot = path.join(mobileRoot, "android");
const isWin = process.platform === "win32";
const gradlew = path.join(androidRoot, isWin ? "gradlew.bat" : "gradlew");

const explicitApiUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
if (!explicitApiUrl) {
  console.error(
    "EXPO_PUBLIC_API_URL must be set explicitly. Refusing to embed the production API.",
  );
  process.exit(1);
}

const channel = process.env.PROPNINJA_APK_CHANNEL?.trim();
if (variant === "assembleRelease") {
  if (channel !== "isolated-qa" && channel !== "production") {
    console.error("PROPNINJA_APK_CHANNEL must be isolated-qa or production for a release build.");
    process.exit(1);
  }
  const productionOrigin = "https://crm-production-e81d.up.railway.app";
  let parsed;
  try {
    parsed = new URL(explicitApiUrl);
  } catch {
    console.error("EXPO_PUBLIC_API_URL is not a valid URL.");
    process.exit(1);
  }
  const loopback = parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost";
  if (channel === "isolated-qa" && !loopback) {
    console.error("Isolated QA release builds must use the loopback API.");
    process.exit(1);
  }
  if (channel === "production" && explicitApiUrl.replace(/\/$/, "") !== productionOrigin) {
    console.error("Production release builds must use the approved production API origin.");
    process.exit(1);
  }
  for (const name of [
    "PROPNINJA_CRM_KEYSTORE",
    "PROPNINJA_CRM_KEY_ALIAS",
    "PROPNINJA_CRM_KEYSTORE_PASSWORD_FILE",
  ]) {
    if (!process.env[name]?.trim()) {
      console.error(`${name} is required. Release builds do not fall back to the debug keystore.`);
      process.exit(1);
    }
  }
}

const env = {
  ...process.env,
  EXPO_NO_METRO_WORKSPACE_ROOT: "1",
  NODE_ENV: "production",
  EXPO_PUBLIC_API_URL: explicitApiUrl,
  NODE_OPTIONS: process.env.NODE_OPTIONS ?? "--max-old-space-size=8192",
  // Keep Metro lean while Gradle is also running (avoids JS heap OOM on 16GB machines).
  METRO_MAX_WORKERS: process.env.METRO_MAX_WORKERS ?? "1",
};

const manifestPath = path.join(androidRoot, "app", "src", "main", "AndroidManifest.xml");
const xmlDir = path.join(androidRoot, "app", "src", "main", "res", "xml");
const productionNetworkName = "production_cleartext_disabled";
let originalManifest = null;

function applyNetworkPolicy() {
  if (variant !== "assembleRelease") return;
  fs.mkdirSync(xmlDir, { recursive: true });
  fs.writeFileSync(
    path.join(xmlDir, `${productionNetworkName}.xml`),
    `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="false" />
</network-security-config>
`,
  );
  originalManifest = fs.readFileSync(manifestPath, "utf8");
  const configName = channel === "production" ? productionNetworkName : "isolated_cleartext";
  const updated = originalManifest.replace(
    /android:networkSecurityConfig="@xml\/[^"]+"/,
    `android:networkSecurityConfig="@xml/${configName}"`,
  );
  fs.writeFileSync(manifestPath, updated);
}

function restoreNetworkPolicy() {
  if (originalManifest != null) fs.writeFileSync(manifestPath, originalManifest);
}

applyNetworkPolicy();
let result;
try {
  result = spawnSync(
    gradlew,
    [
      variant,
      `-PreactNativeArchitectures=${architectures}`,
      `-PEXPO_PUBLIC_API_URL=${explicitApiUrl}`,
    ],
    {
      cwd: androidRoot,
      env,
      stdio: "inherit",
      shell: isWin,
    },
  );
} finally {
  restoreNetworkPolicy();
}

process.exit(result.status ?? 1);
