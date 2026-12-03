import Constants from "expo-constants";
import { Platform } from "react-native";

const DEV_API_PORT = process.env.EXPO_PUBLIC_API_PORT ?? "3001";

/** Must match app.config.ts and eas.json — Mumbai production API. */
export const PRODUCTION_API_URL = "https://crm-production-e81d.up.railway.app";

type ExpoExtra = {
  apiUrl?: string;
};

/** Hosts treated as production/cloud for __DEV__ isolation checks. */
export function isProductionApiUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return (
      host.endsWith(".railway.app") ||
      host.includes("prod") ||
      host.includes("production") ||
      url.replace(/\/$/, "") === PRODUCTION_API_URL
    );
  } catch {
    return false;
  }
}

function configuredApiUrl(): string | undefined {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (fromEnv) return fromEnv.replace(/\/$/, "");

  const fromExtra = (Constants.expoConfig?.extra as ExpoExtra | undefined)?.apiUrl?.trim();
  if (fromExtra) return fromExtra.replace(/\/$/, "");

  return undefined;
}

/** True under Jest / NODE_ENV=test — automated runs must never target production. */
export function isAutomatedTestRuntime(): boolean {
  return (
    process.env.JEST_WORKER_ID !== undefined ||
    process.env.VITEST === "true" ||
    process.env.NODE_ENV === "test"
  );
}

/**
 * In __DEV__, refuse silent use of production/cloud API unless explicitly opted in.
 * In automated test runtimes, production URLs are always refused (override ignored).
 * Release / EAS production profiles remain unchanged.
 */
export function assertDevApiIsolation(url: string): void {
  if (!isProductionApiUrl(url)) return;
  // Automated tests may never target production — override is ignored.
  if (isAutomatedTestRuntime()) {
    throw new Error(
      "Refusing production/cloud API URL in automated tests. Use a local or mocked API URL.",
    );
  }
  if (!__DEV__) return;
  const allow = process.env.EXPO_PUBLIC_ALLOW_PRODUCTION_API_IN_DEV === "true";
  if (allow) return;
  throw new Error(
    "Refusing production/cloud API URL in development. Point EXPO_PUBLIC_API_URL at a local/isolated API, or set EXPO_PUBLIC_ALLOW_PRODUCTION_API_IN_DEV=true intentionally.",
  );
}

/**
 * True only for known emulator/simulator hosts. Sideloaded APKs on real phones
 * must never hit 10.0.2.2 / localhost (those hang until timeout).
 */
function isLocalDevHost(): boolean {
  // Expo Go / Metro session — not a standalone installable APK.
  const ownership = Constants.appOwnership;
  if (ownership === "expo") return true;

  // Prefer executionEnvironment when available (standalone | storeClient | bare).
  const execution = (Constants as { executionEnvironment?: string }).executionEnvironment;
  if (execution === "storeClient") return true;
  if (execution === "standalone" || execution === "bare") return false;

  // Fallback: real device vs emulator.
  return Constants.isDevice === false;
}

/**
 * Dev base URL when no EXPO_PUBLIC_API_URL is set:
 * - Expo Go / emulator → localhost bridge
 * - Physical sideloaded APK → production API
 */
function resolveDevApiBaseUrl(): string {
  const explicit = configuredApiUrl();
  if (explicit) return explicit;

  // Standalone / bare installs (including debug APKs shared with agents) always
  // talk to production unless EXPO_PUBLIC_API_URL was baked in at bundle time.
  if (!isLocalDevHost()) {
    return PRODUCTION_API_URL;
  }

  if (Platform.OS === "android") {
    return `http://10.0.2.2:${DEV_API_PORT}`;
  }

  return `http://localhost:${DEV_API_PORT}`;
}

function resolveReleaseApiBaseUrl(): string {
  return configuredApiUrl() ?? PRODUCTION_API_URL;
}

/**
 * Resolved API origin for the current build.
 * - Prefer EXPO_PUBLIC_API_URL / expo.extra.apiUrl when present (baked into APKs)
 * - Never use emulator localhost for sideloaded physical-device APKs
 */
export function getApiBaseUrl(): string {
  const explicit = configuredApiUrl();
  if (explicit) {
    assertDevApiIsolation(explicit);
    return explicit;
  }

  if (__DEV__) {
    const resolved = resolveDevApiBaseUrl();
    assertDevApiIsolation(resolved);
    return resolved;
  }

  return resolveReleaseApiBaseUrl();
}
