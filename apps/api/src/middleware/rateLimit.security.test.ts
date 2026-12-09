import { Hono } from "hono";
import { SignJWT } from "jose";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AUTH_COOKIE_NAME } from "../lib/authCookie.js";
import { getJwtSecret } from "../lib/jwt.js";
import {
  loginEmailRateLimit,
  recordEmailLoginAttempt,
  resetLoginBruteForceForTests,
} from "../lib/loginBruteForce.js";
import { resetRateLimitStoreForTests } from "../lib/rateLimitStore.js";
import { blockedJtis, revokedUsers, sessionRevokedAfter } from "../lib/tokenBlocklist.js";
import { authMiddleware } from "./auth.js";
import {
  authenticatedUserRateLimit,
  callsLogRateLimit,
  createIpRateLimiter,
  createUserRateLimiter,
  metaWebhookRateLimit,
  publicIpRateLimitMiddleware,
  refreshRateLimit,
} from "./rateLimit.js";

const userId = "00000000-0000-4000-8000-000000000099";

const dbState = vi.hoisted(() => ({
  rows: [] as Array<Record<string, unknown>>,
}));

vi.mock("../lib/db.js", () => ({
  getDb: () => ({
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => dbState.rows,
        }),
      }),
    }),
  }),
}));

function activeUser() {
  dbState.rows = [
    {
      id: userId,
      role: "agent",
      email: "agent@test.local",
      name: "Test Agent",
      orgId: "00000000-0000-0000-0000-0000000000aa",
      isActive: true,
      isFirstLogin: false,
    },
  ];
}

async function signToken(options?: {
  secret?: Uint8Array;
  expiresInSec?: number;
  jti?: string;
  subject?: string;
}) {
  const now = Math.floor(Date.now() / 1000);
  const exp = now + (options?.expiresInSec ?? 600);
  return new SignJWT({
    sub: options?.subject ?? userId,
    jti: options?.jti ?? "jti-valid",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt(options?.expiresInSec !== undefined && options.expiresInSec < 0 ? exp - 120 : now)
    .setExpirationTime(exp)
    .sign(options?.secret ?? getJwtSecret());
}

function chain() {
  const app = new Hono();
  const verifiedUserLimit = createUserRateLimiter({
    limit: 2,
    windowMs: 60_000,
    bucket: "verified-test",
    methods: "all",
  });
  app.use("*", publicIpRateLimitMiddleware);
  app.use("/api/*", authMiddleware);
  app.use("/api/*", verifiedUserLimit);
  app.use("/api/*", authenticatedUserRateLimit);
  app.get("/api/site-visits", (c) => c.json({ ok: true, userId: c.get("authUser")?.id ?? null }));
  app.post("/api/calls/log", callsLogRateLimit, (c) => c.json({ ok: true }));
  app.post("/api/auth/login", loginEmailRateLimit(), (c) => c.json({ ok: true }));
  app.post("/api/auth/refresh", refreshRateLimit, (c) => c.json({ ok: true }));
  app.post("/api/integrations/meta/webhook", metaWebhookRateLimit, (c) => c.json({ ok: true }));
  return app;
}

describe("rate-limit credential classification", () => {
  beforeEach(() => {
    resetRateLimitStoreForTests();
    resetLoginBruteForceForTests();
    blockedJtis.clear();
    revokedUsers.clear();
    sessionRevokedAfter.clear();
    dbState.rows = [];
  });

  it("applies the anonymous limit to a request without credentials", async () => {
    const app = chain();
    const res = await app.request("/api/site-visits");
    expect(res.status).toBe(401);
  });

  it("rejects an arbitrary cookie and still counts it", async () => {
    const app = chain();
    const res = await app.request("/api/site-visits", {
      headers: { cookie: `${AUTH_COOKIE_NAME}=not-a-jwt` },
    });
    expect(res.status).toBe(401);
    for (let i = 0; i < 99; i++) {
      await app.request("/api/site-visits", {
        headers: { cookie: `${AUTH_COOKIE_NAME}=not-a-jwt` },
      });
    }
    expect(
      (
        await app.request("/api/site-visits", {
          headers: { cookie: `${AUTH_COOKIE_NAME}=not-a-jwt` },
        })
      ).status,
    ).toBe(429);
  });

  it("rejects a malformed bearer token", async () => {
    const app = chain();
    const res = await app.request("/api/site-visits", {
      headers: { Authorization: "Bearer !!!" },
    });
    expect(res.status).toBe(401);
  });

  it("rejects an invalid token signature", async () => {
    const app = chain();
    const token = await signToken({
      secret: new TextEncoder().encode("different-secret-value"),
    });
    const res = await app.request("/api/site-visits", {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(401);
  });

  it("rejects an expired token", async () => {
    const app = chain();
    const token = await signToken({ expiresInSec: -30 });
    const res = await app.request("/api/site-visits", {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(401);
  });

  it("accepts a verified session cookie without using the anonymous allowance", async () => {
    activeUser();
    const app = chain();
    const token = await signToken();
    for (let i = 0; i < 100; i++) {
      expect((await app.request("/api/site-visits")).status).toBe(401);
    }
    expect((await app.request("/api/site-visits")).status).toBe(429);
    const res = await app.request("/api/site-visits", {
      headers: { cookie: `${AUTH_COOKIE_NAME}=${token}` },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { userId: string };
    expect(body.userId).toBe(userId);
  });

  it("accepts a verified bearer token", async () => {
    activeUser();
    const app = chain();
    const token = await signToken();
    const res = await app.request("/api/site-visits", {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(200);
  });

  it("counts a revoked session as anonymous", async () => {
    activeUser();
    const app = chain();
    blockedJtis.add("jti-revoked");
    const token = await signToken({ jti: "jti-revoked" });
    const headers = { Authorization: `Bearer ${token}` };
    expect((await app.request("/api/site-visits", { headers })).status).toBe(401);
    for (let i = 0; i < 99; i++) {
      await app.request("/api/site-visits", { headers });
    }
    expect((await app.request("/api/site-visits", { headers })).status).toBe(429);
  });

  it("keeps the login email limit on the public login route", async () => {
    const app = chain();
    const headers = { "Content-Type": "application/json" };
    const body = JSON.stringify({ email: "nobody@test.local", password: "wrong" });
    for (let i = 0; i < 30; i++) recordEmailLoginAttempt("nobody@test.local");
    expect((await app.request("/api/auth/login", { method: "POST", headers, body })).status).toBe(
      429,
    );
    expect((await app.request("/api/site-visits")).status).toBe(401);
  });

  it("limits refresh on its own bucket and allows another request after the window", async () => {
    const app = new Hono();
    const limit = createIpRateLimiter({
      limit: 2,
      windowMs: 1000,
      bucket: "auth:refresh-test",
      methods: "all",
    });
    app.post("/api/auth/refresh", limit, (c) => {
      if (!c.req.header("x-refresh")) return c.json({ error: "unauthorized" }, 401);
      return c.json({ ok: true, token: "rotated" });
    });
    expect((await app.request("/api/auth/refresh", { method: "POST" })).status).toBe(401);
    expect(
      (
        await app.request("/api/auth/refresh", {
          method: "POST",
          headers: { "x-refresh": "one" },
        })
      ).status,
    ).toBe(200);
    const blocked = await app.request("/api/auth/refresh", {
      method: "POST",
      headers: { "x-refresh": "two" },
    });
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("Retry-After")).toBeTruthy();
    await new Promise((resolve) => setTimeout(resolve, 1100));
    expect(
      (
        await app.request("/api/auth/refresh", {
          method: "POST",
          headers: { "x-refresh": "three" },
        })
      ).status,
    ).toBe(200);
  });

  it("leaves refresh outside the anonymous IP limit", async () => {
    const app = chain();
    for (let i = 0; i < 101; i++) {
      await app.request("/api/site-visits");
    }
    expect((await app.request("/api/site-visits")).status).toBe(429);
    expect((await app.request("/api/auth/refresh", { method: "POST" })).status).toBe(200);
  });

  it("still applies the calls log limiter after verification", async () => {
    activeUser();
    const app = chain();
    const token = await signToken();
    const headers = { Authorization: `Bearer ${token}` };
    expect((await app.request("/api/calls/log", { method: "POST", headers })).status).toBe(200);
  });

  it("still applies the Meta webhook IP limiter", async () => {
    const app = chain();
    for (let i = 0; i < 120; i++) {
      expect((await app.request("/api/integrations/meta/webhook", { method: "POST" })).status).toBe(
        200,
      );
    }
    expect((await app.request("/api/integrations/meta/webhook", { method: "POST" })).status).toBe(
      429,
    );
  });

  it("enforces the anonymous limit after the configured threshold", async () => {
    const app = chain();
    for (let i = 0; i < 100; i++) {
      expect((await app.request("/api/site-visits")).status).toBe(401);
    }
    expect((await app.request("/api/site-visits")).status).toBe(429);
  });

  it("limits a verified user without charging the anonymous allowance", async () => {
    activeUser();
    const app = chain();
    const token = await signToken();
    const headers = { Authorization: `Bearer ${token}` };
    expect((await app.request("/api/site-visits", { headers })).status).toBe(200);
    expect((await app.request("/api/site-visits", { headers })).status).toBe(200);
    expect((await app.request("/api/site-visits", { headers })).status).toBe(429);
    expect((await app.request("/api/site-visits")).status).toBe(401);
  });

  it("counts a bulk-revoked session as anonymous", async () => {
    activeUser();
    const app = chain();
    revokedUsers.add(userId);
    sessionRevokedAfter.set(userId, Math.floor(Date.now() / 1000) + 60);
    const token = await signToken();
    const res = await app.request("/api/site-visits", {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(401);
  });
});
