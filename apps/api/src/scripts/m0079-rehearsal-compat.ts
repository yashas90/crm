import { sql } from "drizzle-orm";
import { getDb } from "../lib/db.js";
import { logOutcome } from "../services/callingDataService.js";
import {
  createDataCentreCallSession,
  submitDataCentreEvidence,
} from "../services/dataCentreCallingService.js";
import {
  PersonalSimCallingError,
  createPersonalSimSession,
} from "../services/personalSimCallingService.js";

const url = new URL(process.env.DATABASE_URL ?? "");
if (
  url.hostname !== "127.0.0.1" ||
  url.port !== "5434" ||
  url.pathname !== "/propninja_m0079_prodcopy_forward_test"
) {
  throw new Error(
    "Refusing to test application compatibility outside the isolated rehearsal database",
  );
}

function rows<T>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[];
  if (result && typeof result === "object" && Array.isArray((result as { rows?: T[] }).rows)) {
    return (result as { rows: T[] }).rows;
  }
  return [];
}

const db = getDb();
const stamp = `rehearsal${Date.now()}`;
const leadPhone = "9000001111";
const contactPhone = "9000002222";

const [org] = rows<{ id: string }>(
  await db.execute(sql`
  select id from organizations where id = '00000000-0000-0000-0000-0000000000aa'::uuid
`),
);
if (!org) throw new Error("single-tenant organization is missing");

const [agent] = rows<{ id: string }>(
  await db.execute(sql`
  insert into users (org_id, username, email, name, role, is_active)
  values ('00000000-0000-0000-0000-0000000000aa', ${stamp}, ${`${stamp}@example.test`}, 'Rehearsal Agent', 'agent', true)
  returning id
`),
);
const [other] = rows<{ id: string }>(
  await db.execute(sql`
  insert into users (org_id, username, email, name, role, is_active)
  values ('00000000-0000-0000-0000-0000000000aa', ${`${stamp}-2`}, ${`${stamp}-2@example.test`}, 'Rehearsal Other', 'agent', true)
  returning id
`),
);
if (!agent || !other) throw new Error("rehearsal users were not created");
const [device] = rows<{ id: string }>(
  await db.execute(sql`
  insert into agent_devices (user_id, device_id, platform, installation_id)
  values (${agent.id}::uuid, ${`dev-${stamp}`}, 'android', ${stamp})
  returning id
`),
);
const episode = crypto.randomUUID();
const [lead] = rows<{ id: string }>(
  await db.execute(sql`
  insert into leads (
    org_id, lead_code, first_name, last_name, phone, assigned_to, assignment_episode_id, lead_status
  ) values (
    '00000000-0000-0000-0000-0000000000aa', ${`RH-${stamp}`}, 'Rehearsal', 'Lead', ${leadPhone},
    ${agent.id}::uuid, ${episode}::uuid, 'new'
  ) returning id
`),
);
if (!device || !lead) throw new Error("rehearsal lead was not created");
const legacy = await createPersonalSimSession({
  actorUserId: agent!.id,
  leadId: lead!.id,
  agentDeviceId: device!.id,
  installationId: stamp,
  destination: leadPhone,
});
const [legacyRow] = rows<{ origin: string | null }>(
  await db.execute(sql`
  select origin from call_attempt_sessions where id = ${legacy.sessionId}::uuid
`),
);

const [contact] = rows<{ id: string }>(
  await db.execute(sql`
  insert into contact_pool (org_id, name, phone, phone_hash, status)
  values ('00000000-0000-0000-0000-0000000000aa', 'Rehearsal Contact', ${contactPhone}, ${`hash-${stamp}`}, 'assigned')
  returning contact_id as id
`),
);
const [record] = rows<{ id: string }>(
  await db.execute(sql`
  insert into agent_calling_data (org_id, contact_pool_id, agent_id, name, phone, status)
  values (
    '00000000-0000-0000-0000-0000000000aa', ${contact!.id}::uuid, ${agent.id}::uuid,
    'Rehearsal Contact', ${contactPhone}, 'pending'
  ) returning record_id as id
`),
);
if (!contact || !record) throw new Error("rehearsal contact was not created");
const centre = await createDataCentreCallSession({
  actorUserId: agent.id,
  recordId: record.id,
  agentDeviceId: device.id,
  installationId: stamp,
  destination: contactPhone,
  simSubscriptionId: "sim-1",
});
await db.execute(sql`
  update agent_calling_data set agent_id = ${other.id}::uuid where record_id = ${record.id}::uuid
`);
const evidence = await submitDataCentreEvidence({
  actorUserId: agent.id,
  sessionId: centre.sessionId,
  callLogId: `rehearsal-${stamp}`,
  durationSeconds: 12,
  deviceObservedAt: new Date(),
  normalizedCallStart: new Date(),
  technicalFailure: false,
  direction: "outgoing",
});
let notesBlocked = false;
try {
  await logOutcome({
    agentId: agent.id,
    recordId: record.id,
    outcome: "callback",
    notes: "previous owner",
    callbackTime: new Date(Date.now() + 86_400_000).toISOString(),
  });
} catch (error) {
  notesBlocked = error instanceof Error && /own calling data|forbidden|only/i.test(error.message);
}
let newSessionBlocked = false;
try {
  await createDataCentreCallSession({
    actorUserId: agent.id,
    recordId: record.id,
    agentDeviceId: device.id,
    installationId: stamp,
    destination: contactPhone,
  });
} catch (error) {
  newSessionBlocked = error instanceof PersonalSimCallingError && error.status !== 200;
}
const [call] = rows<{ user_id: string; origin: string; lead_id: string | null }>(
  await db.execute(sql`
  select user_id, origin, lead_id from call_records where call_attempt_session_id = ${centre.sessionId}::uuid
`),
);
const [owner] = rows<{ owner: string }>(
  await db.execute(sql`
  select agent_id as owner from agent_calling_data where record_id = ${record.id}::uuid
`),
);
const ok =
  (legacyRow?.origin ?? "sales_lead") === "sales_lead" &&
  evidence.eligible === true &&
  call?.user_id === agent.id &&
  call.origin === "data_centre" &&
  call.lead_id == null &&
  owner?.owner === other.id &&
  notesBlocked &&
  newSessionBlocked;
if (!ok) {
  throw new Error(
    `compat legacy=${legacyRow?.origin ?? "default"} eligible=${evidence.eligible} caller=${call?.user_id === agent.id} owner=${owner?.owner === other.id} notes=${notesBlocked} new_session=${newSessionBlocked}`,
  );
}
process.stdout.write("compat_1_0_41_sales_session sales_lead\n");
process.stdout.write("compat_reassignment_attribution data_centre_original_employee\n");
process.exit(0);
