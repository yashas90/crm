import {
  PRODUCTION_API_URL,
  assertDevApiIsolation,
  getApiBaseUrl,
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

describe("getApiBaseUrl", () => {
  const originalDev = (global as { __DEV__?: boolean }).__DEV__;
  const originalAllow = process.env.EXPO_PUBLIC_ALLOW_PRODUCTION_API_IN_DEV;

  afterEach(() => {
    (global as { __DEV__?: boolean }).__DEV__ = originalDev;
    if (originalAllow === undefined) {
      process.env.EXPO_PUBLIC_ALLOW_PRODUCTION_API_IN_DEV = undefined;
    } else {
      process.env.EXPO_PUBLIC_ALLOW_PRODUCTION_API_IN_DEV = originalAllow;
    }
  });

  it("refuses production API in __DEV__ without explicit allow", () => {
    (global as { __DEV__?: boolean }).__DEV__ = true;
    process.env.EXPO_PUBLIC_ALLOW_PRODUCTION_API_IN_DEV = undefined;
    expect(() => getApiBaseUrl()).toThrow(/Refusing production\/cloud API URL/);
  });

  it("allows production API in __DEV__ when explicitly opted in", () => {
    (global as { __DEV__?: boolean }).__DEV__ = true;
    process.env.EXPO_PUBLIC_ALLOW_PRODUCTION_API_IN_DEV = "true";
    expect(getApiBaseUrl()).toBe(PRODUCTION_API_URL);
  });

  it("uses production in release builds without opt-in", () => {
    (global as { __DEV__?: boolean }).__DEV__ = false;
    process.env.EXPO_PUBLIC_ALLOW_PRODUCTION_API_IN_DEV = undefined;
    expect(getApiBaseUrl()).toBe(PRODUCTION_API_URL);
  });
});

describe("isProductionApiUrl / assertDevApiIsolation", () => {
  const originalDev = (global as { __DEV__?: boolean }).__DEV__;

  afterEach(() => {
    (global as { __DEV__?: boolean }).__DEV__ = originalDev;
    process.env.EXPO_PUBLIC_ALLOW_PRODUCTION_API_IN_DEV = undefined;
  });

  it("detects railway production hosts", () => {
    expect(isProductionApiUrl(PRODUCTION_API_URL)).toBe(true);
    expect(isProductionApiUrl("http://10.0.2.2:3001")).toBe(false);
  });

  it("assertDevApiIsolation is a no-op outside __DEV__", () => {
    (global as { __DEV__?: boolean }).__DEV__ = false;
    expect(() => assertDevApiIsolation(PRODUCTION_API_URL)).not.toThrow();
  });
});
