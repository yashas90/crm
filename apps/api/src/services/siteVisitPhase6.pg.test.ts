import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { SINGLE_TENANT_ORG_ID } from "../lib/constants.js";

function phase6Url(): string | null {
  const raw = process.env.PHASE6_DATABASE_URL?.trim();
  if (!raw) return null;
  const parsed = new URL(raw.replace(/^postgresql:/i, "postgres:"));
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  if (
    parsed.hostname !== "127.0.0.1" ||
    parsed.port !== "5434" ||
    parsed.username !== "propninja_test_runner" ||
    database !== "propninja_phase6_test"
  ) {
    return null;
  }
  return raw;
}

const url = phase6Url();
const sql = url ? postgres(url, { max: 1 }) : null;

describe.skipIf(!sql)("phase 6 visit database", () => {
  afterAll(async () => {
    await sql?.end();
  });

  it("is the isolated phase 6 database and rejects an invented visit status", async () => {
    const [identity] = await sql!`
      select current_user, current_database() as database, inet_server_port() as port
    `;
    expect(identity?.current_user).toBe("propninja_test_runner");
    expect(identity?.database).toBe("propninja_phase6_test");
    expect(Number(identity?.port)).toBe(5434);

    const [lead] = await sql!`
      select id from leads
      where org_id = ${SINGLE_TENANT_ORG_ID}::uuid and deleted_at is null
      limit 1
    `;
    const [agent] = await sql!`
      select id from users
      where org_id = ${SINGLE_TENANT_ORG_ID}::uuid and role = 'agent'
      limit 1
    `;
    expect(lead?.id).toBeTruthy();
    expect(agent?.id).toBeTruthy();

    await expect(
      sql!`
        insert into site_visits (
          org_id, lead_id, agent_id, visit_date, visit_time, public_token, status
        ) values (
          ${SINGLE_TENANT_ORG_ID}::uuid,
          ${lead!.id}::uuid,
          ${agent!.id}::uuid,
          '2026-12-20',
          '10:00:00',
          ${`phase6-${Date.now()}`},
          'confirmed'
        )
      `,
    ).rejects.toThrow(/site_visits_status_check/);
  });
});
