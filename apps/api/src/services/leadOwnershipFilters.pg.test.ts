import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "../lib/db.js";
import { leadService } from "./leadService.js";

const databaseUrl = process.env.DATABASE_URL ?? "";
const isolated = /127\.0\.0\.1:5434\/propninja_[a-z0-9_]+_test/.test(databaseUrl);

describe.skipIf(!isolated)("admin-owned lead filters", () => {
  const db = getDb();
  const stamp = `own${Date.now()}`;
  const statuses = [
    ...Array.from({ length: 6 }, () => "new"),
    ...Array.from({ length: 4 }, () => "contacted"),
    ...Array.from({ length: 3 }, () => "qualified"),
    ...Array.from({ length: 2 }, () => "negotiation"),
    ...Array.from({ length: 2 }, () => "won"),
    "lost",
  ];
  let orgId = "";
  let adminId = "";

  afterAll(async () => {
    if (!adminId) return;
    await db.execute(sql`delete from leads where assigned_to = ${adminId}::uuid`);
    await db.execute(sql`delete from users where id = ${adminId}::uuid`);
  });

  it("lists all 18 owned leads, then only the stored new status", async () => {
    const [org] = rows<{ id: string }>(
      await db.execute(sql`select id from organizations order by created_at nulls last limit 1`),
    );
    expect(org?.id).toBeTruthy();
    orgId = org!.id;
    const [admin] = rows<{ id: string }>(
      await db.execute(sql`
        insert into users (org_id, username, email, name, role, is_active)
        values (
          ${orgId}::uuid, ${stamp}, ${`${stamp}@example.test`}, 'Filter Admin', 'admin', true
        )
        returning id
      `),
    );
    adminId = admin!.id;

    for (let index = 0; index < statuses.length; index += 1) {
      const status = statuses[index]!;
      const created = status === "new" ? "2026-01-01T00:00:00.000Z" : "2026-02-01T00:00:00.000Z";
      await db.execute(sql`
        insert into leads (
          org_id, lead_code, first_name, last_name, phone, assigned_to,
          assignment_episode_id, lead_status, created_at
        ) values (
          ${orgId}::uuid, ${`${stamp}-${index}`}, 'Filter', 'Lead', ${`9000018${String(index).padStart(3, "0")}`},
          ${adminId}::uuid, ${crypto.randomUUID()}::uuid, ${status}, ${created}::timestamptz
        )
      `);
    }

    const owned = await leadService.listLeads({ assignedTo: adminId, page: 1, pageSize: 25 });
    const freshNew = await leadService.listLeads({
      assignedTo: adminId,
      status: "new",
      page: 1,
      pageSize: 25,
    });
    const exactNew = await leadService.listLeads({
      assignedTo: adminId,
      status: "new",
      exactStatus: true,
      page: 1,
      pageSize: 25,
    });
    const active = await leadService.listLeads({
      assignedTo: adminId,
      activeOnly: true,
      excludeNew: true,
      page: 1,
      pageSize: 25,
    });
    const counts = await leadService.getScopeCounts({}, { userId: adminId });
    const stages = await leadService.getStageCounts({ assignedTo: adminId });

    expect(counts.my).toBe(18);
    expect(owned.total).toBe(18);
    expect(owned.items).toHaveLength(18);
    expect(freshNew.total).toBe(0);
    expect(exactNew.total).toBe(6);
    expect(stages.new).toBe(6);
    expect(active.total).toBe(9);
    expect(exactNew.items.every((lead) => lead.leadStatus === "new")).toBe(true);
  });
});

function rows<T>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[];
  if (result && typeof result === "object" && Array.isArray((result as { rows?: T[] }).rows)) {
    return (result as { rows: T[] }).rows;
  }
  return [];
}
