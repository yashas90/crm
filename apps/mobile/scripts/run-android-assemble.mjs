/**
 * Runs Gradle assemble with env required for Expo Metro in a pnpm monorepo.
 * BundleHermesCTask is not an Exec task, so build.gradle Exec hooks cannot set this.
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const variant = process.argv[2] === "release" ? "assembleRelease" : "assembleDebug";
// Source-built libraries such as libexpo-modules-core.so follow this list.
// Prebuilt AARs still ship other ABIs, so an arm64-only debug build crashes on the
// x86_64 QA emulator with "couldn't find DSO to load: libexpo-modules-core.so".
// Release stays arm64-v8a so the distributed APK does not add the emulator ABI.
const defaultArchitectures = variant === "assembleRelease" ? "arm64-v8a" : "arm64-v8a,x86_64";
const architectures = process.env.REACT_NATIVE_ARCHITECTURES?.trim() || defaultArchitectures;
const mobileRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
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

const env = {
  ...process.env,
  EXPO_NO_METRO_WORKSPACE_ROOT: "1",
  NODE_ENV: "production",
  EXPO_PUBLIC_API_URL: explicitApiUrl,
  NODE_OPTIONS: process.env.NODE_OPTIONS ?? "--max-old-space-size=8192",
  // Keep Metro lean while Gradle is also running (avoids JS heap OOM on 16GB machines).
  METRO_MAX_WORKERS: process.env.METRO_MAX_WORKERS ?? "1",
};

const result = spawnSync(gradlew, [variant, `-PreactNativeArchitectures=${architectures}`], {
  cwd: androidRoot,
  env,
  stdio: "inherit",
  shell: isWin,
});

process.exit(result.status ?? 1);
