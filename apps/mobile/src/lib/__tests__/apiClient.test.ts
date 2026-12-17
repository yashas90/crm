jest.mock("@/lib/apiBaseUrl", () => ({ getApiBaseUrl: () => "https://api.test" }));
jest.mock("@/lib/auth", () => ({
  getToken: jest.fn().mockReturnValue(null),
  getCurrentUserId: jest.fn(() => "user-1"),
  getRefreshToken: jest.fn(),
  updateTokens: jest.fn(),
  clearAuth: jest.fn(),
}));

import {
  ApiRequestError,
  QueuedOfflineError,
  apiGet,
  apiPost,
  clearInflightGets,
  isQueuedOfflineError,
  setUnauthorizedHandler,
} from "@/lib/apiClient";
import { getCurrentUserId, getRefreshToken, getToken, updateTokens } from "@/lib/auth";

const mockGetToken = getToken as jest.MockedFunction<typeof getToken>;
const mockUserId = getCurrentUserId as jest.MockedFunction<typeof getCurrentUserId>;
const mockRefreshToken = getRefreshToken as jest.MockedFunction<typeof getRefreshToken>;
const mockUpdateTokens = updateTokens as jest.MockedFunction<typeof updateTokens>;

function makeResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("apiGet / apiPost success path", () => {
  beforeEach(() => {
    mockGetToken.mockReturnValue("test-token");
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("resolves with data on ok response", async () => {
    jest
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(makeResponse({ ok: true, data: { id: "1" } }));
    const result = await apiGet<{ id: string }>("/api/test");
    expect(result).toEqual({ id: "1" });
  });

  it("sends Authorization header when token present", async () => {
    const fetchSpy = jest
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(makeResponse({ ok: true, data: {} }));
    await apiGet("/api/test");
    const [, init] = fetchSpy.mock.calls[0];
    expect((init?.headers as Record<string, string>)?.Authorization).toBe("Bearer test-token");
  });

  it("omits Authorization header when no token", async () => {
    mockGetToken.mockReturnValue(null);
    const fetchSpy = jest
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(makeResponse({ ok: true, data: {} }));
    await apiGet("/api/test");
    const [, init] = fetchSpy.mock.calls[0];
    expect((init?.headers as Record<string, string>)?.Authorization).toBeUndefined();
  });

  it("throws ApiRequestError on API error response", async () => {
    jest
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        makeResponse({ ok: false, error: { code: "NOT_FOUND", message: "Not found" } }, 404),
      );
    await expect(apiGet("/api/missing")).rejects.toThrow(ApiRequestError);
  });

  it("does not crash on Railway application-not-found JSON", async () => {
    jest
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        makeResponse(
          { status: "error", code: 404, message: "Application not found", request_id: "abc" },
          404,
        ),
      );
    const err = await apiGet("/api/leads").catch((e) => e);
    expect(err).toBeInstanceOf(ApiRequestError);
    expect((err as ApiRequestError).code).toBe("API_UNAVAILABLE");
    expect((err as ApiRequestError).message).toMatch(/API server is unreachable/i);
  });

  it("thrown error carries code and status", async () => {
    jest
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        makeResponse({ ok: false, error: { code: "FORBIDDEN", message: "No access" } }, 403),
      );
    const err = await apiGet("/api/x").catch((e) => e);
    expect(err).toBeInstanceOf(ApiRequestError);
    expect((err as ApiRequestError).code).toBe("FORBIDDEN");
    expect((err as ApiRequestError).status).toBe(403);
  });

  it("throws NETWORK_ERROR when fetch rejects", async () => {
    jest.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Network failure"));
    jest.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Network failure"));
    jest.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Network failure"));
    jest.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Network failure"));
    const err = await apiGet("/api/x").catch((e) => e);
    expect((err as ApiRequestError).code).toBe("NETWORK_ERROR");
    expect((err as ApiRequestError).message).toContain("Connection issue");
  });

  it("apiPost sends JSON body", async () => {
    const fetchSpy = jest
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(makeResponse({ ok: true, data: { created: true } }));
    await apiPost("/api/leads", { name: "Test" });
    const [, init] = fetchSpy.mock.calls[0];
    expect(init?.method).toBe("POST");
    expect(init?.body).toBe(JSON.stringify({ name: "Test" }));
  });
});

describe("in-flight GET dedup", () => {
  beforeEach(() => {
    clearInflightGets();
    mockGetToken.mockReturnValue("test-token");
    mockUserId.mockReturnValue("user-1");
  });

  afterEach(() => {
    clearInflightGets();
    jest.restoreAllMocks();
  });

  it("shares one request and allows another after it settles", async () => {
    let resolveFetch: (value: Response) => void = () => undefined;
    const fetchSpy = jest.spyOn(globalThis, "fetch").mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve;
        }),
    );
    const first = apiGet<{ items: number[] }>("/api/leads?page=1");
    const second = apiGet<{ items: number[] }>("/api/leads?page=1");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    resolveFetch(makeResponse({ ok: true, data: { items: [] } }));
    await expect(first).resolves.toEqual({ items: [] });
    await expect(second).resolves.toEqual({ items: [] });
    fetchSpy.mockResolvedValueOnce(makeResponse({ ok: true, data: { items: [1] } }));
    await expect(apiGet("/api/leads?page=1")).resolves.toEqual({ items: [1] });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it("starts a new request after a timeout and does not share accounts", async () => {
    const aborted = new Error("Aborted");
    aborted.name = "AbortError";
    const fetchSpy = jest.spyOn(globalThis, "fetch").mockRejectedValueOnce(aborted);
    await expect(apiGet("/api/leads?page=1")).rejects.toMatchObject({ code: "TIMEOUT" });
    fetchSpy.mockResolvedValueOnce(makeResponse({ ok: true, data: { items: ["fresh"] } }));
    await expect(apiGet("/api/leads?page=1")).resolves.toEqual({ items: ["fresh"] });

    let resolveFirst: (value: Response) => void = () => undefined;
    fetchSpy.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFirst = resolve;
        }),
    );
    const firstAccount = apiGet<{ items: string[] }>("/api/leads?page=2");
    mockUserId.mockReturnValue("user-2");
    fetchSpy.mockResolvedValueOnce(makeResponse({ ok: true, data: { items: ["other"] } }));
    await expect(apiGet("/api/leads?page=2")).resolves.toEqual({ items: ["other"] });
    expect(fetchSpy).toHaveBeenCalledTimes(4);
    resolveFirst(makeResponse({ ok: true, data: { items: ["first"] } }));
    await expect(firstAccount).resolves.toEqual({ items: ["first"] });
  });

  it("does not retry a timed-out read", async () => {
    const aborted = new Error("Aborted");
    aborted.name = "AbortError";
    const fetchSpy = jest.spyOn(globalThis, "fetch").mockRejectedValue(aborted);
    const err = await apiGet("/api/leads").catch((error) => error);
    expect((err as ApiRequestError).code).toBe("TIMEOUT");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("drops a shared request when the session changes", async () => {
    let resolveFetch: (value: Response) => void = () => undefined;
    const fetchSpy = jest.spyOn(globalThis, "fetch").mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve;
        }),
    );
    const stale = apiGet("/api/leads?page=1");
    clearInflightGets();
    fetchSpy.mockResolvedValueOnce(makeResponse({ ok: true, data: { items: ["next"] } }));
    await expect(apiGet("/api/leads?page=1")).resolves.toEqual({ items: ["next"] });
    resolveFetch(makeResponse({ ok: true, data: { items: ["old"] } }));
    await expect(stale).resolves.toEqual({ items: ["old"] });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});

describe("unauthorized logout", () => {
  afterEach(() => {
    setUnauthorizedHandler(null);
    jest.restoreAllMocks();
  });

  it("does not call the session handler when logout itself returns 401", async () => {
    const handler = jest.fn();
    setUnauthorizedHandler(handler);
    jest
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        makeResponse({ ok: false, error: { code: "UNAUTHORIZED", message: "Signed out" } }, 401),
      );
    await expect(apiPost("/api/auth/logout", {})).rejects.toThrow(ApiRequestError);
    expect(handler).not.toHaveBeenCalled();
  });

  it("does not log the session out when login fails offline", async () => {
    const handler = jest.fn();
    setUnauthorizedHandler(handler);
    mockGetToken.mockReturnValue(null);
    jest.spyOn(globalThis, "fetch").mockRejectedValueOnce(new TypeError("Network request failed"));
    await expect(
      apiPost("/api/auth/login", { email: "a@example.com", password: "x" }),
    ).rejects.toThrow(ApiRequestError);
    expect(handler).not.toHaveBeenCalled();
  });

  it("refreshes an expired access token once for concurrent 401s", async () => {
    const handler = jest.fn();
    setUnauthorizedHandler(handler);
    mockGetToken.mockReturnValue("expired-access");
    mockRefreshToken.mockReturnValue("refresh-1");
    mockUpdateTokens.mockResolvedValue(undefined);
    let refreshCalls = 0;
    jest.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith("/api/auth/refresh")) {
        refreshCalls += 1;
        return Promise.resolve(
          makeResponse({ ok: true, data: { token: "next-access", refreshToken: "refresh-2" } }),
        );
      }
      if (refreshCalls === 0) {
        return Promise.resolve(
          makeResponse({ ok: false, error: { code: "UNAUTHORIZED", message: "expired" } }, 401),
        );
      }
      return Promise.resolve(makeResponse({ ok: true, data: { ok: true } }));
    });

    await expect(Promise.all([apiGet("/api/leads"), apiGet("/api/calls")])).resolves.toEqual([
      { ok: true },
      { ok: true },
    ]);
    expect(refreshCalls).toBe(1);
    expect(mockUpdateTokens).toHaveBeenCalledWith("next-access", "refresh-2");
    expect(handler).not.toHaveBeenCalled();
  });

  it("refreshes a heartbeat 401 without signing the session out", async () => {
    const handler = jest.fn();
    setUnauthorizedHandler(handler);
    mockGetToken.mockReturnValue("expired-access");
    mockRefreshToken.mockReturnValue("refresh-1");
    mockUpdateTokens.mockResolvedValue(undefined);
    let refreshCalls = 0;
    jest.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith("/api/auth/refresh")) {
        refreshCalls += 1;
        return Promise.resolve(
          makeResponse({ ok: true, data: { token: "next-access", refreshToken: "refresh-2" } }),
        );
      }
      if (refreshCalls === 0) {
        return Promise.resolve(
          makeResponse({ ok: false, error: { code: "UNAUTHORIZED", message: "expired" } }, 401),
        );
      }
      return Promise.resolve(makeResponse({ ok: true, data: { ok: true } }));
    });

    await expect(
      apiPost("/api/locations/device/heartbeat", { at: "now" }, { skipSessionLogout: true }),
    ).resolves.toEqual({ ok: true });
    expect(refreshCalls).toBe(1);
    expect(handler).not.toHaveBeenCalled();
  });

  it("does not sign out when a suppressed heartbeat cannot refresh", async () => {
    const handler = jest.fn();
    setUnauthorizedHandler(handler);
    mockGetToken.mockReturnValue("expired-access");
    mockRefreshToken.mockReturnValue(null);
    jest
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        makeResponse({ ok: false, error: { code: "UNAUTHORIZED", message: "expired" } }, 401),
      );

    await expect(
      apiPost("/api/locations/device/heartbeat", { at: "now" }, { skipSessionLogout: true }),
    ).rejects.toBeInstanceOf(ApiRequestError);
    expect(handler).not.toHaveBeenCalled();
  });
});

describe("QueuedOfflineError", () => {
  it("is instanceof QueuedOfflineError", () => {
    const err = new QueuedOfflineError("offline");
    expect(err).toBeInstanceOf(QueuedOfflineError);
    expect(err.name).toBe("QueuedOfflineError");
  });

  it("isQueuedOfflineError returns true", () => {
    expect(isQueuedOfflineError(new QueuedOfflineError("x"))).toBe(true);
  });

  it("isQueuedOfflineError returns false for plain Error", () => {
    expect(isQueuedOfflineError(new Error("x"))).toBe(false);
  });
});
