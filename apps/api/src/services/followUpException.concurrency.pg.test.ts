import { assignmentRuleState, leadAssignmentRules } from "@propninja/db";
import { eq } from "drizzle-orm";
import postgres from "postgres";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { SINGLE_TENANT_ORG_ID } from "../lib/constants.js";
import { db } from "../lib/db.js";
import { NextActionRequiredError } from "../lib/nextActionRequirement.js";
import { reassignLead } from "./callingDataService.js";
import {
  assignmentLockProbe,
  createFollowUpException,
  lockLead,
} from "./followUpExceptionService.js";
import {
  readStoredAssignmentPolicy,
  writeGlobalAssignmentPolicy,
} from "./inboundLeadAssignment.js";
import { LeadDuplicatePhoneError, leadService } from "./leadService.js";
import { siteVisitService } from "./siteVisitService.js";
import { createUserService } from "./userService.js";

const url = process.env.DATABASE_URL ?? "";
const isolated =
  /^postgresql:\/\/propninja_test_runner:[^@]+@127\.0\.0\.1:5434\/propninja_phase3a_test$/.test(
    url,
  );

type LeadRow = {
  id: string;
  assigned_to: string | null;
  assignment_episode_id: string | null;
  lead_status: string;
  follow_up_count: number;
  deleted_at: Date | null;
  next_followup_at: Date | null;
};

describe.skipIf(!isolated)("phase 3b concurrency A-Z", () => {
  const sql = postgres(url, { max: 4 });
  const createdLeadIds: string[] = [];

  afterEach(() => {
    assignmentLockProbe.afterLock = undefined;
  });

  afterAll(async () => {
    if (createdLeadIds.length > 0) {
      await sql`delete from lead_follow_up_exceptions where lead_id = any(${createdLeadIds}::uuid[])`;
      await sql`delete from lead_activities where lead_id = any(${createdLeadIds}::uuid[])`;
      await sql`delete from lead_assignments where lead_id = any(${createdLeadIds}::uuid[])`;
      await sql`delete from site_visits where lead_id = any(${createdLeadIds}::uuid[])`;
      await sql`delete from leads where id = any(${createdLeadIds}::uuid[])`;
    }
    await sql.end();
  });

  async function users() {
    const rows = await sql<{ id: string; role: string }[]>`
      select id, role from users
      where org_id = ${SINGLE_TENANT_ORG_ID} and is_active = true
      order by role, id
    `;
    const admin = rows.find((row) => row.role === "admin");
    const agents = rows.filter((row) => row.role === "agent");
    if (!admin || agents.length < 2) throw new Error("need an admin and two agents");
    return { adminId: admin.id, agentA: agents[0]!.id, agentB: agents[1]!.id };
  }

  function phone() {
    return `9${Date.now().toString().slice(-9)}${Math.floor(Math.random() * 10)}`;
  }

  async function withRoundRobinAssignment() {
    const previous = await readStoredAssignmentPolicy(db);
    await writeGlobalAssignmentPolicy(db, { mode: "round_robin", employeeId: null });
    return async () => {
      await writeGlobalAssignmentPolicy(db, previous);
    };
  }

  async function seed(assignedTo: string, status = "new") {
    const lead = await leadService.createLead(
      { firstName: "Phase", lastName: "3B", phone: phone(), leadStatus: status },
      { assignedTo, actingUserId: assignedTo },
    );
    createdLeadIds.push(lead.id);
    return lead.id;
  }

  async function cover(leadId: string, actor: string, withException = false) {
    await leadService.updateLead({
      leadId,
      actingUserId: actor,
      payload: {
        leadStatus: "qualified",
        ...(withException
          ? { exceptionReason: "Coverage", exceptionDurationHours: 48 }
          : { nextFollowupAt: "2099-01-01T00:00:00.000Z" }),
      },
    });
  }

  async function row(leadId: string): Promise<LeadRow> {
    const [lead] = await sql<LeadRow[]>`
      select id, assigned_to, assignment_episode_id, lead_status, follow_up_count,
             deleted_at, next_followup_at
      from leads where id = ${leadId}
    `;
    if (!lead) throw new Error("lead missing");
    return lead;
  }

  async function exceptions(leadId: string) {
    return sql<
      {
        assignment_episode_id: string;
        resolved_at: Date | null;
        resolution_reason: string | null;
        resolution_actor: string | null;
        resolved_by: string | null;
        org_id: string;
      }[]
    >`
      select assignment_episode_id, resolved_at, resolution_reason, resolution_actor, resolved_by, org_id
      from lead_follow_up_exceptions where lead_id = ${leadId} order by created_at
    `;
  }

  async function historyCount(leadId: string) {
    const [count] = await sql<{ n: number }[]>`
      select count(*)::int as n from lead_assignments where lead_id = ${leadId}
    `;
    return count?.n ?? 0;
  }

  async function insertException(leadId: string, actor: string) {
    return db.transaction(async (tx) =>
      createFollowUpException(tx, {
        leadId,
        createdBy: actor,
        reason: "Concurrent",
        durationHours: 48,
        at: new Date(),
      }),
    );
  }

  async function overlap<T, U>(first: () => Promise<T>, second: () => Promise<U>) {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let held = false;
    assignmentLockProbe.afterLock = async () => {
      if (held) return;
      held = true;
      await gate;
    };
    const firstRun = first();
    const started = Date.now();
    while (!held && Date.now() - started < 3000) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    const secondRun = second();
    let sawLock = false;
    const observeUntil = Date.now() + 2000;
    while (Date.now() < observeUntil) {
      const waiting = await sql<{ n: number }[]>`
        select count(*)::int as n from pg_stat_activity
        where datname = current_database() and wait_event_type = 'Lock'
      `;
      if ((waiting[0]?.n ?? 0) > 0) {
        sawLock = true;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    assignmentLockProbe.afterLock = undefined;
    release();
    const [left, right] = await Promise.allSettled([firstRun, secondRun]);
    return { sawLock, held, left, right };
  }

  it("A rejects the overlapping exception insert", async () => {
    const { agentA } = await users();
    const leadId = await seed(agentA);
    await cover(leadId, agentA, false);
    await sql`update leads set next_followup_at = null where id = ${leadId}`;
    const race = await overlap(
      () => insertException(leadId, agentA),
      () => insertException(leadId, agentA),
    );
    expect(race.held).toBe(true);
    expect(race.sawLock).toBe(true);
    const rows = await exceptions(leadId);
    const open = rows.filter((item) => item.resolved_at === null);
    expect(open).toHaveLength(1);
    const rejected = [race.left, race.right].filter((item) => item.status === "rejected");
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({
      code: "EXCEPTION_ALREADY_ACTIVE",
    });
    expect((await row(leadId)).follow_up_count).toBe(0);
  });

  it("B allows one completion and rejects the duplicate timestamp", async () => {
    const { agentA } = await users();
    const leadId = await seed(agentA);
    await cover(leadId, agentA, false);
    const next = "2099-06-01T04:30:00.000Z";
    const race = await overlap(
      () =>
        leadService.updateFollowUp({
          leadId,
          actingUserId: agentA,
          nextFollowupAt: next,
          markComplete: true,
        }),
      () =>
        leadService.updateFollowUp({
          leadId,
          actingUserId: agentA,
          nextFollowupAt: next,
          markComplete: true,
        }),
    );
    expect(race.sawLock).toBe(true);
    const codes = [race.left, race.right]
      .filter((item) => item.status === "rejected")
      .map((item) => (item as PromiseRejectedResult).reason);
    expect(
      codes.some(
        (error) => error instanceof NextActionRequiredError && error.code === "DUPLICATE_FOLLOW_UP",
      ),
    ).toBe(true);
    expect((await row(leadId)).follow_up_count).toBe(1);
  });

  it("C closes an open exception when reassignment wins the lock", async () => {
    const { agentA, agentB, adminId } = await users();
    const leadId = await seed(agentA);
    await cover(leadId, agentA, true);
    const before = await row(leadId);
    const race = await overlap(
      () => insertException(leadId, agentA),
      () => leadService.assignLead({ leadId, userId: agentB, actingUserId: adminId }),
    );
    expect(race.sawLock).toBe(true);
    const after = await row(leadId);
    expect(after.assigned_to).toBe(agentB);
    expect(after.assignment_episode_id).not.toBe(before.assignment_episode_id);
    const rows = await exceptions(leadId);
    expect(
      rows.some(
        (item) =>
          item.assignment_episode_id === before.assignment_episode_id && item.resolved_at === null,
      ),
    ).toBe(false);
    const reverseId = await seed(agentA);
    await cover(reverseId, agentA, true);
    const reverseBefore = await row(reverseId);
    const reverse = await overlap(
      () => leadService.assignLead({ leadId: reverseId, userId: agentB, actingUserId: adminId }),
      () => insertException(reverseId, agentA),
    );
    expect(reverse.sawLock).toBe(true);
    const reverseRows = await exceptions(reverseId);
    expect(
      reverseRows.some(
        (item) =>
          item.assignment_episode_id === reverseBefore.assignment_episode_id &&
          item.resolved_at === null,
      ),
    ).toBe(false);
  });

  it("D keeps a future follow-up and no effective exception", async () => {
    const { agentA } = await users();
    const leadId = await seed(agentA);
    await cover(leadId, agentA, true);
    const race = await overlap(
      () =>
        leadService.updateFollowUp({
          leadId,
          actingUserId: agentA,
          nextFollowupAt: "2099-07-01T04:30:00.000Z",
          markComplete: false,
        }),
      () => insertException(leadId, agentA),
    );
    expect(race.sawLock).toBe(true);
    const after = await row(leadId);
    expect(after.next_followup_at).not.toBeNull();
    const rows = await exceptions(leadId);
    expect(rows.filter((item) => item.resolved_at === null)).toHaveLength(0);
    const reverseId = await seed(agentA);
    await cover(reverseId, agentA, true);
    const reverse = await overlap(
      () => insertException(reverseId, agentA),
      () =>
        leadService.updateFollowUp({
          leadId: reverseId,
          actingUserId: agentA,
          nextFollowupAt: "2099-08-01T04:30:00.000Z",
          markComplete: false,
        }),
    );
    expect(reverse.sawLock).toBe(true);
    expect((await exceptions(reverseId)).filter((item) => item.resolved_at === null)).toHaveLength(
      0,
    );
  });

  it("E closes the exception when an eligible visit is scheduled", async () => {
    const { agentA } = await users();
    const leadId = await seed(agentA);
    await cover(leadId, agentA, true);
    const race = await overlap(
      () => insertException(leadId, agentA),
      () =>
        siteVisitService.create({
          leadId,
          agentId: agentA,
          visitDate: "2027-03-15",
          visitTime: "10:00",
          scheduledBy: agentA,
        }),
    );
    expect(race.sawLock).toBe(true);
    const rows = await exceptions(leadId);
    expect(rows.some((item) => item.resolution_reason === "site_visit_scheduled")).toBe(true);
    expect(rows.filter((item) => item.resolved_at === null)).toHaveLength(0);
    const reverseId = await seed(agentA);
    await cover(reverseId, agentA, true);
    const reverse = await overlap(
      () =>
        siteVisitService.create({
          leadId: reverseId,
          agentId: agentA,
          visitDate: "2027-05-15",
          visitTime: "12:00",
          scheduledBy: agentA,
        }),
      () => insertException(reverseId, agentA),
    );
    expect(reverse.sawLock).toBe(true);
    expect((await exceptions(reverseId)).filter((item) => item.resolved_at === null)).toHaveLength(
      0,
    );
  });

  it("F replaces one expired exception and rejects the second insert", async () => {
    const { agentA } = await users();
    const leadId = await seed(agentA);
    await cover(leadId, agentA, true);
    await sql`
      update lead_follow_up_exceptions as e
      set created_at = t.stamp - interval '48 hours',
          expires_at = t.stamp
      from (select date_trunc('second', clock_timestamp()) as stamp) t
      where e.lead_id = ${leadId} and e.resolved_at is null
    `;
    const race = await overlap(
      () => insertException(leadId, agentA),
      () => insertException(leadId, agentA),
    );
    expect(race.sawLock).toBe(true);
    const rows = await exceptions(leadId);
    expect(rows.filter((item) => item.resolution_reason === "expired").length).toBeGreaterThan(0);
    expect(rows.filter((item) => item.resolved_at === null)).toHaveLength(1);
  });

  it("G does not reopen a resolved exception when the visit is cancelled", async () => {
    const { agentA } = await users();
    const leadId = await seed(agentA);
    await cover(leadId, agentA, true);
    const visit = await siteVisitService.create({
      leadId,
      agentId: agentA,
      visitDate: "2027-04-15",
      visitTime: "11:00",
      scheduledBy: agentA,
    });
    const closed = await exceptions(leadId);
    expect(closed.some((item) => item.resolution_reason === "site_visit_scheduled")).toBe(true);
    await siteVisitService.update(visit!.id, { status: "cancelled" });
    const after = await exceptions(leadId);
    expect(after.every((item) => item.resolved_at !== null)).toBe(true);

    const raceId = await seed(agentA);
    await cover(raceId, agentA, false);
    await sql`update leads set next_followup_at = null where id = ${raceId}`;
    const liveVisit = await siteVisitService.create({
      leadId: raceId,
      agentId: agentA,
      visitDate: "2027-06-15",
      visitTime: "11:00",
      scheduledBy: agentA,
    });
    const beforeCount = (await row(raceId)).follow_up_count;
    const race = await overlap(
      () =>
        leadService.updateFollowUp({
          leadId: raceId,
          actingUserId: agentA,
          nextFollowupAt: "2020-01-01T00:00:00.000Z",
          markComplete: true,
        }),
      () => siteVisitService.update(liveVisit!.id, { status: "cancelled" }),
    );
    expect(race.sawLock).toBe(true);
    const raced = await row(raceId);
    const rejected = [race.left, race.right].some(
      (item) =>
        item.status === "rejected" &&
        item.reason instanceof NextActionRequiredError &&
        item.reason.code === "NEXT_ACTION_REQUIRED",
    );
    expect(rejected || raced.follow_up_count === beforeCount + 1).toBe(true);
    if (rejected) expect(raced.follow_up_count).toBe(beforeCount);
    expect((await exceptions(raceId)).every((item) => item.resolved_at !== null)).toBe(true);

    const reverseId = await seed(agentA);
    await cover(reverseId, agentA, false);
    await sql`update leads set next_followup_at = null where id = ${reverseId}`;
    const reverseVisit = await siteVisitService.create({
      leadId: reverseId,
      agentId: agentA,
      visitDate: "2027-07-15",
      visitTime: "11:00",
      scheduledBy: agentA,
    });
    const reverseBefore = (await row(reverseId)).follow_up_count;
    const reverse = await overlap(
      () => siteVisitService.update(reverseVisit!.id, { status: "cancelled" }),
      () =>
        leadService.updateFollowUp({
          leadId: reverseId,
          actingUserId: agentA,
          nextFollowupAt: "2020-01-01T00:00:00.000Z",
          markComplete: true,
        }),
    );
    expect(reverse.sawLock).toBe(true);
    const reverseRow = await row(reverseId);
    const reverseRejected = [reverse.left, reverse.right].some(
      (item) =>
        item.status === "rejected" &&
        item.reason instanceof NextActionRequiredError &&
        item.reason.code === "NEXT_ACTION_REQUIRED",
    );
    expect(reverseRejected || reverseRow.follow_up_count === reverseBefore + 1).toBe(true);
    if (reverseRejected) expect(reverseRow.follow_up_count).toBe(reverseBefore);
    expect((await exceptions(reverseId)).every((item) => item.resolved_at !== null)).toBe(true);
  });

  it("H rolls back a rejected duration without changing the lead", async () => {
    const { agentA } = await users();
    const leadId = await seed(agentA);
    const before = await row(leadId);
    await expect(
      leadService.updateLead({
        leadId,
        actingUserId: agentA,
        payload: {
          leadStatus: "qualified",
          exceptionReason: "Bad duration",
          exceptionDurationHours: 0,
        },
      }),
    ).rejects.toBeTruthy();
    const after = await row(leadId);
    expect(after.lead_status).toBe(before.lead_status);
    expect(after.assignment_episode_id).toBe(before.assignment_episode_id);
    expect(await exceptions(leadId)).toHaveLength(0);
  });

  it("I treats an exception as expired when the lock wait crosses expires_at", async () => {
    const { agentA } = await users();
    const leadId = await seed(agentA);
    await cover(leadId, agentA, true);
    await sql`
      update lead_follow_up_exceptions as e
      set created_at = t.stamp + interval '2 seconds' - interval '1 hour',
          expires_at = t.stamp + interval '2 seconds'
      from (select clock_timestamp() as stamp) t
      where e.lead_id = ${leadId} and e.resolved_at is null
    `;
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let held = false;
    assignmentLockProbe.afterLock = async () => {
      if (held) return;
      held = true;
      await gate;
    };
    const holder = db.transaction(async (tx) => {
      await lockLead(tx, leadId);
    });
    const started = Date.now();
    while (!held && Date.now() - started < 3000) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    const replacement = insertException(leadId, agentA);
    let sawLock = false;
    const observeUntil = Date.now() + 4500;
    while (Date.now() < observeUntil) {
      const waiting = await sql<{ n: number }[]>`
        select count(*)::int as n from pg_stat_activity
        where datname = current_database() and wait_event_type = 'Lock'
      `;
      if ((waiting[0]?.n ?? 0) > 0) sawLock = true;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assignmentLockProbe.afterLock = undefined;
    release();
    await holder;
    await replacement;
    expect(sawLock).toBe(true);
    const rows = await exceptions(leadId);
    expect(rows.some((item) => item.resolution_reason === "expired")).toBe(true);
    expect(rows.filter((item) => item.resolved_at === null)).toHaveLength(1);
  });

  it("follow-up completion reads clock_timestamp after the exception lock", async () => {
    const { agentA } = await users();
    const leadId = await seed(agentA);
    await cover(leadId, agentA, true);
    await sql`update leads set next_followup_at = null where id = ${leadId}`;
    await sql`
      update lead_follow_up_exceptions as e
      set created_at = t.stamp + interval '2 seconds' - interval '1 hour',
          expires_at = t.stamp + interval '2 seconds'
      from (select clock_timestamp() as stamp) t
      where e.lead_id = ${leadId} and e.resolved_at is null
    `;
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let held = false;
    const holder = sql.begin(async (tx) => {
      await tx`
        select id from lead_follow_up_exceptions
        where lead_id = ${leadId} and resolved_at is null
        for update
      `;
      held = true;
      await gate;
    });
    const started = Date.now();
    while (!held && Date.now() - started < 3000) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    const completion = leadService.updateFollowUp({
      leadId,
      actingUserId: agentA,
      nextFollowupAt: "2020-01-01T00:00:00.000Z",
      markComplete: true,
    });
    let sawLock = false;
    const observeUntil = Date.now() + 4500;
    while (Date.now() < observeUntil) {
      const waiting = await sql<{ n: number }[]>`
        select count(*)::int as n from pg_stat_activity
        where datname = current_database() and wait_event_type = 'Lock'
      `;
      if ((waiting[0]?.n ?? 0) > 0) sawLock = true;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    release();
    await holder;
    await expect(completion).rejects.toMatchObject({ code: "NEXT_ACTION_REQUIRED" });
    expect(sawLock).toBe(true);
    expect((await exceptions(leadId)).filter((item) => item.resolved_at === null)).toHaveLength(1);
    expect((await row(leadId)).follow_up_count).toBe(0);
  });

  it("J keeps the original exception resolved across an A to B to A return", async () => {
    const { agentA, agentB, adminId } = await users();
    const leadId = await seed(agentA);
    await cover(leadId, agentA, true);
    const first = await row(leadId);
    await leadService.assignLead({ leadId, userId: agentB, actingUserId: adminId });
    await leadService.assignLead({ leadId, userId: agentA, actingUserId: adminId });
    const after = await row(leadId);
    expect(after.assigned_to).toBe(agentA);
    expect(after.assignment_episode_id).not.toBe(first.assignment_episode_id);
    const rows = await exceptions(leadId);
    const original = rows.find(
      (item) => item.assignment_episode_id === first.assignment_episode_id,
    );
    expect(original?.resolution_reason).toBe("reassigned");
    expect(original?.resolved_at).not.toBeNull();
  });

  it("K rotates the episode when the same user is assigned again", async () => {
    const { agentA, adminId } = await users();
    const leadId = await seed(agentA);
    await cover(leadId, agentA, true);
    const before = await row(leadId);
    await leadService.assignLead({
      leadId,
      userId: agentA,
      actingUserId: adminId,
      assignWithHistory: true,
    });
    const after = await row(leadId);
    expect(after.assigned_to).toBe(agentA);
    expect(after.assignment_episode_id).not.toBe(before.assignment_episode_id);
    const rows = await exceptions(leadId);
    expect(rows[0]?.resolution_reason).toBe("reassigned");
  });

  it("L releases to the NA pool and rejects a later exception", async () => {
    const { agentA } = await users();
    const leadId = await seed(agentA, "not_interested");
    await sql`
      update leads set assignment_episode_id = ${crypto.randomUUID()} where id = ${leadId}
    `;
    await sql`
      insert into lead_follow_up_exceptions (
        org_id, lead_id, assignment_episode_id, created_by, assigned_to_at_creation,
        reason, created_at, expires_at
      )
      select l.org_id, l.id, l.assignment_episode_id, l.assigned_to, l.assigned_to,
             'Open', t.stamp, t.stamp + interval '48 hours'
      from leads l
      cross join (select date_trunc('second', clock_timestamp()) as stamp) t
      where l.id = ${leadId}
    `;
    await leadService.releaseLeadToNaPool(leadId);
    await expect(insertException(leadId, agentA)).rejects.toMatchObject({
      code: "EXCEPTION_ASSIGNMENT_EPISODE_INVALID",
    });
    const after = await row(leadId);
    expect(after.assigned_to).toBeNull();
    expect(after.assignment_episode_id).toBeNull();
    const rows = await exceptions(leadId);
    expect(rows[0]?.resolution_actor).toBe("system");
    expect(rows[0]?.resolution_reason).toBe("reassigned");

    const reverseId = await seed(agentA, "dropped");
    await sql`
      update leads set assignment_episode_id = ${crypto.randomUUID()} where id = ${reverseId}
    `;
    await sql`
      insert into lead_follow_up_exceptions (
        org_id, lead_id, assignment_episode_id, created_by, assigned_to_at_creation,
        reason, created_at, expires_at
      )
      select l.org_id, l.id, l.assignment_episode_id, l.assigned_to, l.assigned_to,
             'Open', t.stamp, t.stamp + interval '48 hours'
      from leads l
      cross join (select date_trunc('second', clock_timestamp()) as stamp) t
      where l.id = ${reverseId}
    `;
    const reverse = await overlap(
      () => insertException(reverseId, agentA),
      () => leadService.releaseLeadToNaPool(reverseId),
    );
    expect(reverse.sawLock).toBe(true);
    const released = await row(reverseId);
    expect(released.assigned_to).toBeNull();
    expect((await exceptions(reverseId)).filter((item) => item.resolved_at === null)).toHaveLength(
      0,
    );
  });

  it("M reassigns through calling data and closes the exception", async () => {
    const { agentA, agentB, adminId } = await users();
    const leadId = await seed(agentA);
    await cover(leadId, agentA, true);
    await reassignLead(adminId, leadId, agentB);
    const after = await row(leadId);
    expect(after.assigned_to).toBe(agentB);
    const rows = await exceptions(leadId);
    expect(rows[0]?.resolution_reason).toBe("reassigned");
    expect(rows[0]?.resolution_actor).toBe("user");
    const reverseId = await seed(agentA);
    await cover(reverseId, agentA, true);
    const beforeEpisode = (await row(reverseId)).assignment_episode_id;
    const reverse = await overlap(
      () => insertException(reverseId, agentA),
      () => reassignLead(adminId, reverseId, agentB),
    );
    expect(reverse.sawLock).toBe(true);
    const reverseRow = await row(reverseId);
    expect(reverseRow.assigned_to).toBe(agentB);
    const reverseRows = await exceptions(reverseId);
    expect(
      reverseRows.some(
        (item) => item.assignment_episode_id === beforeEpisode && item.resolved_at === null,
      ),
    ).toBe(false);
  });

  it("N records a system actor for NA-pool release", async () => {
    const { agentA } = await users();
    const leadId = await seed(agentA, "dropped");
    const episode = crypto.randomUUID();
    await sql`update leads set assignment_episode_id = ${episode} where id = ${leadId}`;
    await sql`
      insert into lead_follow_up_exceptions (
        org_id, lead_id, assignment_episode_id, created_by, assigned_to_at_creation,
        reason, created_at, expires_at
      )
      select org_id, id, assignment_episode_id, assigned_to, assigned_to,
             'Job', clock_timestamp(), clock_timestamp() + interval '48 hours'
      from leads where id = ${leadId}
    `;
    await leadService.releaseLeadToNaPool(leadId);
    const rows = await exceptions(leadId);
    expect(rows[0]?.resolution_actor).toBe("system");
    expect(rows[0]?.resolved_by).toBeNull();
  });

  it("O archives the exception on soft delete", async () => {
    const { agentA } = await users();
    const leadId = await seed(agentA);
    await cover(leadId, agentA, true);
    await leadService.softDeleteLead(leadId, agentA);
    const after = await row(leadId);
    expect(after.deleted_at).not.toBeNull();
    const rows = await exceptions(leadId);
    expect(rows[0]?.resolution_reason).toBe("lead_archived");
    expect(rows[0]?.resolution_actor).toBe("user");
    await expect(insertException(leadId, agentA)).rejects.toMatchObject({
      code: "EXCEPTION_ASSIGNMENT_EPISODE_INVALID",
    });
    const reverseId = await seed(agentA);
    await cover(reverseId, agentA, true);
    const reverse = await overlap(
      () => insertException(reverseId, agentA),
      () => leadService.softDeleteLead(reverseId, agentA),
    );
    expect(reverse.sawLock).toBe(true);
    expect((await row(reverseId)).deleted_at).not.toBeNull();
    expect((await exceptions(reverseId)).filter((item) => item.resolved_at === null)).toHaveLength(
      0,
    );
  });

  it("P and Q store the locked lead episode and organization", async () => {
    const { agentA } = await users();
    const leadId = await seed(agentA);
    await cover(leadId, agentA, false);
    await sql`update leads set next_followup_at = null where id = ${leadId}`;
    const before = await row(leadId);
    await insertException(leadId, agentA);
    const rows = await exceptions(leadId);
    expect(rows[0]?.assignment_episode_id).toBe(before.assignment_episode_id);
    expect(rows[0]?.org_id).toBe(SINGLE_TENANT_ORG_ID);
  });

  it("R closes the exception when the lead leaves a covered status", async () => {
    const { agentA } = await users();
    const leadId = await seed(agentA);
    await cover(leadId, agentA, true);
    await leadService.updateLead({
      leadId,
      actingUserId: agentA,
      payload: { leadStatus: "contacted" },
    });
    const rows = await exceptions(leadId);
    expect(rows[0]?.resolution_reason).toBe("status_changed");
    await expect(
      leadService.updateLead({
        leadId,
        actingUserId: agentA,
        payload: { leadStatus: "qualified" },
      }),
    ).rejects.toMatchObject({ code: "NEXT_ACTION_REQUIRED" });
    const reverseId = await seed(agentA);
    await cover(reverseId, agentA, true);
    const reverse = await overlap(
      () => insertException(reverseId, agentA),
      () =>
        leadService.updateLead({
          leadId: reverseId,
          actingUserId: agentA,
          payload: { leadStatus: "contacted" },
        }),
    );
    expect(reverse.sawLock).toBe(true);
    expect((await row(reverseId)).lead_status).toBe("contacted");
    expect((await exceptions(reverseId)).filter((item) => item.resolved_at === null)).toHaveLength(
      0,
    );
  });

  it("S does not consume the round-robin cursor when creation rolls back", async () => {
    const restoreMode = await withRoundRobinAssignment();
    try {
      const { adminId, agentA, agentB } = await users();
      const [lowest] = await sql<{ priority: number }[]>`
      select coalesce(min(priority), 0) as priority from lead_assignment_rules
    `;
      const [rule] = await db
        .insert(leadAssignmentRules)
        .values({
          orgId: SINGLE_TENANT_ORG_ID,
          name: "phase3b-cursor",
          priority: lowest!.priority - 1,
          strategy: "round_robin",
          assigneeIds: [agentA, agentB],
          conditions: { sources: ["phase3b-cursor"] },
          isActive: true,
          createdBy: adminId,
        })
        .returning();
      const before = await sql<{ last_assigned_index: number }[]>`
      select last_assigned_index from assignment_rule_state where rule_id = ${rule!.id}
    `;
      const shared = phone();
      const existing = await leadService.createLead(
        { firstName: "Existing", phone: shared, leadStatus: "new" },
        { assignedTo: adminId, actingUserId: adminId },
      );
      createdLeadIds.push(existing.id);
      await expect(
        leadService.createLead(
          {
            firstName: "Cursor",
            phone: phone(),
            leadSource: "phase3b-cursor",
            leadStatus: "qualified",
            exceptionReason: "Rollback",
          },
          { allocate: true, actingUserId: crypto.randomUUID() },
        ),
      ).rejects.toMatchObject({ code: "EXCEPTION_ASSIGNMENT_EPISODE_INVALID" });
      await expect(
        leadService.createLead(
          { firstName: "Dup", phone: shared, leadSource: "phase3b-cursor", leadStatus: "new" },
          { allocate: true, actingUserId: adminId },
        ),
      ).rejects.toBeInstanceOf(LeadDuplicatePhoneError);
      const after = await sql<{ last_assigned_index: number }[]>`
      select last_assigned_index from assignment_rule_state where rule_id = ${rule!.id}
    `;
      expect(after[0]?.last_assigned_index ?? null).toBe(before[0]?.last_assigned_index ?? null);
      const created = await leadService.createLead(
        { firstName: "Ok", phone: phone(), leadSource: "phase3b-cursor", leadStatus: "new" },
        { allocate: true, actingUserId: adminId },
      );
      createdLeadIds.push(created.id);
      const advanced = await sql<{ last_assigned_index: number }[]>`
      select last_assigned_index from assignment_rule_state where rule_id = ${rule!.id}
    `;
      expect(advanced[0]?.last_assigned_index).toBe(0);
      await db.delete(assignmentRuleState).where(eq(assignmentRuleState.ruleId, rule!.id));
      await db.delete(leadAssignmentRules).where(eq(leadAssignmentRules.id, rule!.id));
    } finally {
      await restoreMode();
    }
  });

  it("concurrent round-robin allocations keep every cursor update", async () => {
    const restoreMode = await withRoundRobinAssignment();
    try {
      const { adminId, agentA, agentB } = await users();
      const [lowest] = await sql<{ priority: number }[]>`
      select coalesce(min(priority), 0) as priority from lead_assignment_rules
    `;
      const [rule] = await db
        .insert(leadAssignmentRules)
        .values({
          orgId: SINGLE_TENANT_ORG_ID,
          name: "phase3b-concurrent-cursor",
          priority: (lowest?.priority ?? 0) - 1,
          strategy: "round_robin",
          assigneeIds: [agentA, agentB],
          conditions: { sources: ["phase3b-concurrent"] },
          isActive: true,
          createdBy: adminId,
        })
        .returning();
      try {
        const [first, second] = await Promise.all([
          leadService.createLead(
            {
              firstName: "Alloc",
              lastName: "One",
              phone: phone(),
              leadSource: "phase3b-concurrent",
              leadStatus: "new",
            },
            { allocate: true, actingUserId: adminId },
          ),
          leadService.createLead(
            {
              firstName: "Alloc",
              lastName: "Two",
              phone: phone(),
              leadSource: "phase3b-concurrent",
              leadStatus: "new",
            },
            { allocate: true, actingUserId: adminId },
          ),
        ]);
        createdLeadIds.push(first.id, second.id);
        expect(new Set([first.assignedTo, second.assignedTo])).toEqual(new Set([agentA, agentB]));
        const [state] = await sql<{ last_assigned_index: number }[]>`
        select last_assigned_index from assignment_rule_state where rule_id = ${rule!.id}
      `;
        expect(state?.last_assigned_index).toBe(1);
        const [stored] = await sql<{ leads: number; exceptions: number }[]>`
        select
          (select count(*)::int from leads where id in (${first.id}, ${second.id})) as leads,
          (select count(*)::int from lead_follow_up_exceptions where lead_id in (${first.id}, ${second.id})) as exceptions
      `;
        expect(stored?.leads).toBe(2);
        expect(stored?.exceptions).toBe(0);
      } finally {
        await db.delete(assignmentRuleState).where(eq(assignmentRuleState.ruleId, rule!.id));
        await db.delete(leadAssignmentRules).where(eq(leadAssignmentRules.id, rule!.id));
      }
    } finally {
      await restoreMode();
    }
  });

  it("T does not write assignment history for a history-less round trip", async () => {
    const { agentA, agentB, adminId } = await users();
    const leadId = await seed(agentA);
    const beforeHistory = await historyCount(leadId);
    const first = await row(leadId);
    await leadService.assignLead({
      leadId,
      userId: agentB,
      actingUserId: adminId,
      assignWithHistory: false,
    });
    const middle = await row(leadId);
    await leadService.assignLead({
      leadId,
      userId: agentA,
      actingUserId: adminId,
      assignWithHistory: false,
    });
    const after = await row(leadId);
    expect(await historyCount(leadId)).toBe(beforeHistory);
    expect(
      new Set([
        first.assignment_episode_id,
        middle.assignment_episode_id,
        after.assignment_episode_id,
      ]).size,
    ).toBe(3);
  });

  it("U lazy-initializes one episode while the second session waits", async () => {
    const { agentA } = await users();
    const leadId = await seed(agentA);
    await sql`update leads set assignment_episode_id = null, lead_status = 'qualified', next_followup_at = null where id = ${leadId}`;
    const race = await overlap(
      () => insertException(leadId, agentA),
      () => insertException(leadId, agentA),
    );
    expect(race.sawLock).toBe(true);
    const after = await row(leadId);
    expect(after.assignment_episode_id).not.toBeNull();
    const rows = await exceptions(leadId);
    expect(rows.every((item) => item.assignment_episode_id === after.assignment_episode_id)).toBe(
      true,
    );
    expect(await historyCount(leadId)).toBe(0);
  });

  it("V leaves an unassigned lead without an episode", async () => {
    const { agentA } = await users();
    const leadId = await seed(agentA);
    await sql`update leads set lead_status = 'not_interested' where id = ${leadId}`;
    await leadService.releaseLeadToNaPool(leadId);
    await expect(insertException(leadId, agentA)).rejects.toMatchObject({
      code: "EXCEPTION_ASSIGNMENT_EPISODE_INVALID",
    });
    await leadService.addNote({ leadId, userId: agentA, text: "Still unassigned" });
    const after = await row(leadId);
    expect(after.assigned_to).toBeNull();
    expect(after.assignment_episode_id).toBeNull();
  });

  it("W keeps the episode on an unchanged-owner patch", async () => {
    const { agentA, adminId } = await users();
    const leadId = await seed(agentA);
    await leadService.assignLead({ leadId, userId: agentA, actingUserId: adminId });
    const before = await row(leadId);
    await leadService.updateLead({
      leadId,
      actingUserId: adminId,
      payload: { assignedTo: agentA, notes: "same owner" },
    });
    const after = await row(leadId);
    expect(after.assignment_episode_id).toBe(before.assignment_episode_id);
  });

  it("X restores the episode when an ownership transaction rolls back", async () => {
    const { agentA, agentB, adminId } = await users();
    const leadId = await seed(agentA);
    await cover(leadId, agentA, true);
    const before = await row(leadId);
    const beforeHistory = await historyCount(leadId);
    assignmentLockProbe.afterLock = async () => {
      throw new Error("forced rollback");
    };
    await expect(
      leadService.assignLead({ leadId, userId: agentB, actingUserId: adminId }),
    ).rejects.toThrow("forced rollback");
    const after = await row(leadId);
    expect(after.assigned_to).toBe(before.assigned_to);
    expect(after.assignment_episode_id).toBe(before.assignment_episode_id);
    expect(await historyCount(leadId)).toBe(beforeHistory);
    const rows = await exceptions(leadId);
    expect(rows[0]?.resolved_at).toBeNull();
  });

  it("Y reassigns a deleted user's lead onto a new episode", async () => {
    const { adminId, agentA } = await users();
    const userId = crypto.randomUUID();
    await sql`
      insert into users (id, org_id, username, email, name, role, is_active)
      values (
        ${userId}, ${SINGLE_TENANT_ORG_ID}, ${`p3b-${userId.slice(0, 8)}`},
        ${`${userId}@phase3b.test`}, 'Phase 3B', 'agent', true
      )
    `;
    const leadId = await seed(userId);
    const before = await row(leadId);
    const usersApi = createUserService(db);
    await usersApi.deleteWithLeadReassignment(userId, { reassignToUserIds: [agentA] }, adminId);
    const after = await row(leadId);
    expect(after.assigned_to).toBe(agentA);
    expect(after.assignment_episode_id).not.toBe(before.assignment_episode_id);
    const [gone] = await sql<
      { n: number }[]
    >`select count(*)::int as n from users where id = ${userId}`;
    expect(gone?.n).toBe(0);
  });

  it("Z keeps history filters on the rows that were actually written", async () => {
    const { agentA, agentB, adminId } = await users();
    const leadId = await seed(agentA);
    await leadService.assignLead({
      leadId,
      userId: agentB,
      actingUserId: adminId,
      assignWithHistory: true,
    });
    const withHistory = await historyCount(leadId);
    await leadService.assignLead({
      leadId,
      userId: agentA,
      actingUserId: adminId,
      assignWithHistory: false,
    });
    expect(await historyCount(leadId)).toBe(withHistory);
    const listed = await leadService.listLeads({
      assignedFrom: agentA,
      page: 1,
      pageSize: 50,
    });
    expect(listed.items.some((item) => item.id === leadId)).toBe(true);
  });
});
