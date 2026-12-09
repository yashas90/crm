import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import app from "../index.js";
import { REFRESH_COOKIE_NAME } from "../lib/authCookie.js";

function soleAdminUrl(): string | null {
  const raw = process.env.DATABASE_URL?.trim();
  if (!raw) return null;
  const parsed = new URL(raw.replace(/^postgresql:/i, "postgres:"));
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  if (
    parsed.hostname !== "127.0.0.1" ||
    parsed.port !== "5434" ||
    database !== "propninja_phase14_sole_admin_test"
  ) {
    return null;
  }
  return raw;
}

function cookiePair(response: Response, name: string): string | null {
  const rows =
    typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [];
  const match = rows.find((row) => row.startsWith(`${name}=`));
  return match ? (match.split(";")[0] ?? null) : null;
}

describe.skipIf(!soleAdminUrl())("refresh rotation on the sole-admin disposable database", () => {
  const sql = postgres(soleAdminUrl()!, { max: 1 });

  afterAll(async () => {
    await sql.end();
  });

  it("rotates one session, rejects the concurrent replay, and accepts the replacement", async () => {
    const [identity] = await sql<{ database_name: string; admins: number }[]>`
      select current_database() as database_name,
        (select count(*)::int from users where role = 'admin' and is_active = true) as admins
    `;
    expect(identity?.database_name).toBe("propninja_phase14_sole_admin_test");
    expect(identity?.admins).toBe(1);

    const login = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "admin@propninja.local", password: "admin" }),
    });
    expect(login.status).toBe(200);
    const refresh = cookiePair(login, REFRESH_COOKIE_NAME);
    expect(refresh).toBeTruthy();

    const replay = () =>
      app.request("/api/auth/refresh", {
        method: "POST",
        headers: { Cookie: refresh! },
      });
    const [first, second] = await Promise.all([replay(), replay()]);
    const statuses = [first.status, second.status].sort();
    expect(statuses).toEqual([200, 401]);
    const winner = first.status === 200 ? first : second;
    const replacement = cookiePair(winner, REFRESH_COOKIE_NAME);
    expect(replacement).toBeTruthy();
    expect(replacement).not.toBe(refresh);

    const replayed = await replay();
    expect(replayed.status).toBe(401);

    const rotated = await app.request("/api/auth/refresh", {
      method: "POST",
      headers: { Cookie: replacement! },
    });
    expect(rotated.status).toBe(200);

    const missing = await app.request("/api/auth/refresh", { method: "POST" });
    expect(missing.status).toBe(401);
  });
});
