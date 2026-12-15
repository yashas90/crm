import { classifyCall } from "@propninja/types/call-metrics";
import { afterAll, describe, expect, it } from "vitest";
import { SINGLE_TENANT_ORG_ID } from "../lib/constants.js";
import {
  createPersonalSimSession,
  openAssignmentEscalation,
  submitPersonalSimEvidence,
} from "./personalSimCallingService.js";

function phase9Url(): string | null {
  const raw = process.env.DATABASE_URL?.trim();
  if (!raw) return null;
  let parsed: URL;
  try {
    parsed = new URL(raw.replace(/^postgresql:/i, "postgres:"));
  } catch {
    return null;
  }
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  if (
    parsed.hostname !== "127.0.0.1" ||
    parsed.port !== "5434" ||
    parsed.username !== "propninja_test_runner" ||
    database !== "propninja_phase9_test"
  ) {
    return null;
  }
  return raw;
}

const url = phase9Url();
const ORG = SINGLE_TENANT_ORG_ID;
const RUN = `sla${Date.now().toString(36)}`;

describe.skipIf(!url)("personal SIM duration separates reporting from escalation", () => {
  let agentId = "";
  let deviceId = "";
  const installationId = `${RUN}-install`;

  afterAll(async () => {
    if (!agentId) return;
    const { sql } = await import("drizzle-orm");
    const { getDb } = await import("../lib/db.js");
    const db = getDb();
    await db.execute(
      sql`delete from lead_assignment_escalations where assignee_user_id = ${agentId}::uuid`,
    );
    await db.execute(sql`delete from call_records where user_id = ${agentId}::uuid`);
  });

  it("counts 0, 1 and 2 seconds as dialled and not connected, and connects from 3 seconds", async () => {
    const { sql } = await import("drizzle-orm");
    const { getDb } = await import("../lib/db.js");
    const db = getDb();
    const inserted = await db.execute(sql`
      insert into users (org_id, username, email, name, role, is_active)
      values (${ORG}::uuid, ${RUN}, ${`${RUN}@example.test`}, 'Duration Agent', 'agent', true)
      returning id
    `);
    agentId = String(inserted[0]?.id ?? "");
    const device = await db.execute(sql`
      insert into agent_devices (user_id, device_id, platform, installation_id)
      values (${agentId}::uuid, ${`${RUN}-device`}, 'android', ${installationId})
      returning id
    `);
    deviceId = String(device[0]?.id ?? "");
    const [schedule] = await db.execute<{ org_id: string }>(sql`
      select org_id from escalation_schedules where org_id = ${ORG}::uuid
    `);
    if (!schedule) {
      await db.execute(sql`
        insert into escalation_schedules (
          org_id, enabled, timezone, working_days, opens_at, closes_at, deadline_working_minutes
        ) values (
          ${ORG}::uuid, false, 'Asia/Kolkata', ARRAY[1,2,3,4,5]::smallint[], '10:00', '19:00', 30
        )
      `);
    }
    const results: Array<{
      duration: number;
      eligible: boolean;
      callRecord: boolean;
      resolved: boolean;
      kind: string;
      talk: number;
    }> = [];

    for (const duration of [0, 1, 2, 3, 10]) {
      const phone = String(9601000000 + duration);
      const episode = crypto.randomUUID();
      const lead = await db.execute(sql`
        insert into leads (
          org_id, lead_code, assigned_to, assignment_episode_id, first_name, last_name,
          phone, lead_status, lead_source
        ) values (
          ${ORG}::uuid, ${`${RUN}-${duration}`}, ${agentId}::uuid, ${episode}::uuid,
          'Duration', 'Lead', ${phone}, 'new', 'referral'
        )
        returning id
      `);
      const leadId = String(lead[0]?.id ?? "");
      await db.transaction(async (tx) => {
        await openAssignmentEscalation(tx, {
          id: leadId,
          orgId: ORG,
          assignedTo: agentId,
          assignmentEpisodeId: episode,
        });
      });
      const due = new Date(Date.now() + 60 * 60 * 1000);
      await db.execute(sql`
        insert into lead_assignment_escalations (
          assignment_episode_id, org_id, lead_id, assignee_user_id, schedule_version,
          schedule_snapshot, started_at, due_at
        ) values (
          ${episode}::uuid, ${ORG}::uuid, ${leadId}::uuid, ${agentId}::uuid, 1,
          '{"timezone":"Asia/Kolkata","working_days":[1,2,3,4,5],"opens_at":"10:00","closes_at":"19:00","version":1}'::jsonb,
          clock_timestamp(), ${due.toISOString()}::timestamptz
        )
        on conflict (assignment_episode_id) do nothing
      `);
      const session = await createPersonalSimSession({
        actorUserId: agentId,
        leadId,
        agentDeviceId: deviceId,
        installationId,
        destination: phone,
      });
      const evidence = await submitPersonalSimEvidence({
        actorUserId: agentId,
        sessionId: session.sessionId,
        callLogId: `${RUN}-${duration}`,
        durationSeconds: duration,
        deviceObservedAt: new Date(),
        normalizedCallStart: new Date(),
        technicalFailure: false,
      });
      const [escalation] = await db.execute<{ resolved_at: Date | null }>(sql`
        select resolved_at from lead_assignment_escalations
        where assignment_episode_id = ${episode}::uuid
      `);
      const reported = classifyCall({
        direction: "outgoing",
        durationSeconds: duration,
        status: "completed",
        outcome: duration >= 3 ? null : "no_answer",
      });
      results.push({
        duration,
        eligible: evidence.eligible,
        callRecord: evidence.callRecordId != null,
        resolved: escalation?.resolved_at != null,
        kind: reported.kind,
        talk: reported.talkSeconds,
      });
    }

    expect(results).toEqual([
      {
        duration: 0,
        eligible: false,
        callRecord: true,
        resolved: false,
        kind: "not_connected",
        talk: 0,
      },
      {
        duration: 1,
        eligible: true,
        callRecord: true,
        resolved: false,
        kind: "not_connected",
        talk: 0,
      },
      {
        duration: 2,
        eligible: true,
        callRecord: true,
        resolved: false,
        kind: "not_connected",
        talk: 0,
      },
      { duration: 3, eligible: true, callRecord: true, resolved: true, kind: "answered", talk: 3 },
      {
        duration: 10,
        eligible: true,
        callRecord: true,
        resolved: true,
        kind: "answered",
        talk: 10,
      },
    ]);
  });
});
