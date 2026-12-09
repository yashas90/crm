import fs from "node:fs";
import path from "node:path";
import { createDb } from "@propninja/db";
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { loadIncentiveDeals } from "../lib/incentiveData.js";

function secret(name: string) {
  const file = path.join("D:/Development/PostgreSQL/CRM-Test/secrets", name);
  if (!fs.existsSync(file)) return null;
  const value = fs.readFileSync(file, "utf8").trim();
  return value.length > 0 ? value : null;
}

const password = secret("runner.pwd");
const url = password
  ? `postgresql://propninja_test_runner:${encodeURIComponent(password)}@127.0.0.1:5434/propninja_phase9_test`
  : null;
const sql = url ? postgres(url, { max: 1 }) : null;
const otherOrg = "00000000-0000-4000-8000-0000000009b1";

describe.skipIf(!sql)("phase 9 finance persistence", () => {
  afterAll(async () => {
    if (!sql) return;
    await sql`delete from transaction_closures where org_id = ${otherOrg}`;
    await sql`delete from organizations where id = ${otherOrg}`;
    await sql.end();
  });

  it("uses the disposable phase 9 database with the applied collection ledger", async () => {
    const [identity] = await sql!<
      { db: string; role: string; super: boolean; collections: string | null }[]
    >`
      select current_database() as db,
        current_user as role,
        rolsuper as super,
        to_regclass('public.commission_collections')::text as collections
      from pg_roles
      where rolname = current_user
    `;
    expect(identity?.db).toBe("propninja_phase9_test");
    expect(identity?.role).toBe("propninja_test_runner");
    expect(identity?.super).toBe(false);
    expect(identity?.collections).toBe("commission_collections");
  });

  it("keeps another organization's closure out of the incentive load", async () => {
    await sql!`
      insert into organizations (id, name, slug)
      values (${otherOrg}, 'Phase 9 other', 'phase9-other')
      on conflict (id) do nothing
    `;
    await sql!`
      insert into transaction_closures (org_id, tcf_code, status, net_revenue)
      values (${otherOrg}, 'P9-OTHER', 'approved', 900000)
    `;
    const db = createDb(url!);
    const deals = await loadIncentiveDeals(db);
    await db.$client.end();
    expect(deals.some((deal) => deal.tcfCode === "P9-OTHER")).toBe(false);
  });

  it("does not let a booking guard rewrite closures", async () => {
    const [guard] = await sql!<{ src: string }[]>`
      select p.prosrc as src
      from pg_proc p
      where p.proname = 'sales_bookings_guard'
    `;
    expect(guard?.src.toLowerCase().includes("transaction_closures")).toBe(false);
    expect(guard?.src.toLowerCase().includes("incentive")).toBe(false);
  });
});
