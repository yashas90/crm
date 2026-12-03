import { users } from "@propninja/db";
import { eq } from "drizzle-orm";
import type { Context, Next } from "hono";
import { jwtVerify } from "jose";
import { getAuthCookie } from "../lib/authCookie.js";
import { getDb } from "../lib/db.js";
import { getJwtSecret } from "../lib/jwt.js";
import { isJtiBlocked, isUserSessionRevoked } from "../lib/tokenBlocklist.js";

export type AuthUser = {
  id: string;
  role: "admin" | "manager" | "agent";
  email: string;
  name: string;
  orgId: string;
  isFirstLogin: boolean;
};

declare module "hono" {
  interface ContextVariableMap {
    authUser: AuthUser;
    db: ReturnType<typeof getDb>;
  }
}

function bearerToken(c: Context) {
  const header = c.req.header("Authorization");
  if (!header?.startsWith("Bearer ")) return null;
  const token = header.slice(7).trim();
  return token.length > 0 ? token : null;
}

export type AccessTokenResolution =
  | { status: "missing" }
  | { status: "rejected"; message: string }
  | { status: "ok"; user: AuthUser };

/** Shared access-token check used by auth and by rate-limit classification. */
export async function resolveAccessToken(c: Context): Promise<AccessTokenResolution> {
  const token = bearerToken(c) ?? getAuthCookie(c) ?? null;
  if (!token) return { status: "missing" };

  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    const sub = payload.sub;
    const jti = typeof payload.jti === "string" ? payload.jti : null;
    const iat = typeof payload.iat === "number" ? payload.iat : null;

    if (typeof sub !== "string") {
      return { status: "rejected", message: "Invalid token claims" };
    }

    if (jti && isJtiBlocked(jti)) {
      return { status: "rejected", message: "Token has been revoked" };
    }

    if (iat !== null && isUserSessionRevoked(sub, iat)) {
      return { status: "rejected", message: "Session has been revoked" };
    }

    const db = getDb();
    const [row] = await db.select().from(users).where(eq(users.id, sub)).limit(1);

    if (!row?.isActive) {
      return { status: "rejected", message: "Invalid or expired token" };
    }

    const role = row.role;
    if (role !== "admin" && role !== "manager" && role !== "agent") {
      return { status: "rejected", message: "Invalid token claims" };
    }

    return {
      status: "ok",
      user: {
        id: row.id,
        role,
        email: row.email,
        name: row.name,
        orgId: row.orgId,
        isFirstLogin: row.isFirstLogin,
      },
    };
  } catch {
    return { status: "rejected", message: "Invalid or expired token" };
  }
}

export const authMiddleware = async (c: Context, next: Next) => {
  const path = new URL(c.req.url).pathname;
  if (
    path === "/api/auth/login" ||
    path === "/api/auth/refresh" ||
    path === "/api/auth/forgot-password" ||
    path === "/api/auth/reset-password" ||
    path.startsWith("/api/auth/reset-password/") ||
    path.startsWith("/api/integrations/meta/") ||
    path.startsWith("/api/integrations/portal/") ||
    path.startsWith("/api/integrations/whatsapp/") ||
    /^\/api\/documents\/[^/]+\/view$/.test(path) ||
    path === "/api/google-calendar/callback" ||
    path === "/api/meta/oauth/callback"
  ) {
    c.set("db", getDb());
    await next();
    return;
  }

  const existing = c.get("authUser");
  if (existing) {
    c.set("db", getDb());
    await next();
    return;
  }

  const resolved = await resolveAccessToken(c);
  if (resolved.status !== "ok") {
    const message = resolved.status === "missing" ? "Missing or invalid token" : resolved.message;
    return c.json({ ok: false, error: { code: "UNAUTHORIZED", message } }, 401);
  }

  c.set("authUser", resolved.user);
  c.set("db", getDb());
  await next();
};
