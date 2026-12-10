import fs from "node:fs";
import path from "node:path";
import {
  PRODUCTION_API_URL,
  assertDevApiIsolation,
  getApiBaseUrl,
  isAutomatedTestRuntime,
  isProductionApiUrl,
} from "@/lib/apiBaseUrl";

jest.mock("expo-constants", () => ({
  __esModule: true,
  default: {
    appOwnership: null,
    executionEnvironment: "standalone",
    isDevice: true,
    expoConfig: {
      extra: {
        apiUrl: "https://crm-production-e81d.up.railway.app",
      },
    },
  },
}));

const ENV_KEYS = [
  "EXPO_PUBLIC_ALLOW_PRODUCTION_API_IN_DEV",
  "EXPO_PUBLIC_API_URL",
  "JEST_WORKER_ID",
  "NODE_ENV",
] as const;

const savedEnv: Record<string, string | undefined> = {};

function restoreEnv(key: string, value: string | undefined) {
  if (value === undefined) {
    Reflect.deleteProperty(process.env, key);
  } else {
    Reflect.set(process.env, key, value);
  }
}

function setDev(value: boolean | undefined) {
  (global as { __DEV__?: boolean }).__DEV__ = value;
}

describe("getApiBaseUrl", () => {
  const originalDev = (global as { __DEV__?: boolean }).__DEV__;

  beforeEach(() => {
    for (const key of ENV_KEYS) {
      savedEnv[key] = process.env[key];
    }
    Reflect.deleteProperty(process.env, "EXPO_PUBLIC_API_URL");
  });

  afterEach(() => {
    setDev(originalDev);
    for (const key of ENV_KEYS) {
      restoreEnv(key, savedEnv[key]);
    }
  });

  it("refuses production API in __DEV__ without explicit allow", () => {
    setDev(true);
    Reflect.deleteProperty(process.env, "EXPO_PUBLIC_ALLOW_PRODUCTION_API_IN_DEV");
    expect(() => getApiBaseUrl()).toThrow(/Refusing production\/cloud API URL/);
  });

  it("refuses production API in automated tests even when override is set", () => {
    setDev(true);
    process.env.EXPO_PUBLIC_ALLOW_PRODUCTION_API_IN_DEV = "true";
    expect(isAutomatedTestRuntime()).toBe(true);
    expect(() => getApiBaseUrl()).toThrow(/automated tests/);
  });

  it("requires an explicit API URL outside Expo Go and emulators", () => {
    setDev(false);
    Reflect.deleteProperty(process.env, "EXPO_PUBLIC_API_URL");
    const constants = jest.requireMock("expo-constants").default as {
      expoConfig: { extra: { apiUrl?: string } };
    };
    constants.expoConfig.extra.apiUrl = "";
    expect(() => getApiBaseUrl()).toThrow(/explicit/i);
    constants.expoConfig.extra.apiUrl = "https://crm-production-e81d.up.railway.app";
  });

  it("allows isolated non-production API URLs in tests", () => {
    setDev(false);
    const constants = jest.requireMock("expo-constants").default as {
      expoConfig: { extra: { apiUrl?: string } };
    };
    const previous = constants.expoConfig.extra.apiUrl;
    constants.expoConfig.extra.apiUrl = "http://10.0.2.2:3001";
    expect(getApiBaseUrl()).toBe("http://10.0.2.2:3001");
    constants.expoConfig.extra.apiUrl = previous;
  });
});

describe("isProductionApiUrl / assertDevApiIsolation", () => {
  const originalDev = (global as { __DEV__?: boolean }).__DEV__;

  beforeEach(() => {
    for (const key of ENV_KEYS) {
      savedEnv[key] = process.env[key];
    }
    Reflect.deleteProperty(process.env, "EXPO_PUBLIC_API_URL");
  });

  afterEach(() => {
    setDev(originalDev);
    for (const key of ENV_KEYS) {
      restoreEnv(key, savedEnv[key]);
    }
  });

  it("detects railway production hosts", () => {
    expect(isProductionApiUrl(PRODUCTION_API_URL)).toBe(true);
    expect(isProductionApiUrl("http://10.0.2.2:3001")).toBe(false);
  });

  it("assertDevApiIsolation allows local URLs in automated tests", () => {
    setDev(true);
    expect(() => assertDevApiIsolation("http://localhost:3001")).not.toThrow();
  });

  it("assertDevApiIsolation blocks production in tests regardless of __DEV__ or override", () => {
    setDev(false);
    process.env.EXPO_PUBLIC_ALLOW_PRODUCTION_API_IN_DEV = "true";
    expect(() => assertDevApiIsolation(PRODUCTION_API_URL)).toThrow(/automated tests/);
  });

  it("probes the configured API instead of a hardcoded production host", () => {
    const source = fs.readFileSync(path.join(__dirname, "../../../index.js"), "utf8");
    expect(source).not.toContain("crm-production-e81d.up.railway.app");
    expect(source).toContain("getApiBaseUrl()");
  });
});
