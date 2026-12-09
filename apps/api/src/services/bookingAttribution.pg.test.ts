import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";

function phase7Url(): string | null {
  const raw = process.env.PHASE7_DATABASE_URL?.trim();
  if (!raw) return null;
  const parsed = new URL(raw.replace(/^postgresql:/i, "postgres:"));
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  if (
    parsed.hostname !== "127.0.0.1" ||
    parsed.port !== "5434" ||
    parsed.username !== "propninja_test_runner" ||
    (database !== "propninja_phase7_test" &&
      !/^propninja_phase14_booking_[a-z0-9]+_test$/.test(database))
  ) {
    return null;
  }
  return raw;
}

const url = phase7Url();
const sql = url ? postgres(url, { max: 1 }) : null;

describe.skipIf(!sql)("phase 7 booking database", () => {
  afterAll(async () => {
    await sql?.end();
  });

  it("is the isolated phase 7 database and tracks migration 0077", async () => {
    const [identity] = await sql!`
      select current_user, current_database() as database, inet_server_port() as port,
        (select rolsuper from pg_roles where rolname = current_user) as rolsuper
    `;
    expect(identity?.current_user).toBe("propninja_test_runner");
    expect(identity?.database).toMatch(/^propninja_(phase7_test|phase14_booking_[a-z0-9]+_test)$/);
    expect(Number(identity?.port)).toBe(5434);
    expect(identity?.rolsuper).toBe(false);

    const [table] = await sql!`
      select to_regclass('public.sales_bookings') as name
    `;
    expect(table?.name).toBe("sales_bookings");
  });
});
