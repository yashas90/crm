import fs from "node:fs";
import path from "node:path";
import { createDb } from "@propninja/db";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { appraisalContribution } from "../lib/appraisalMath.js";
import { SINGLE_TENANT_ORG_ID } from "../lib/constants.js";
import { loadIncentiveDeals } from "../lib/incentiveData.js";
import { slabIncentive, splitEsop, summarizeAgentIncentive } from "../lib/incentiveMath.js";
import { redactManagerCustomerView } from "../lib/leadMasking.js";
import {
  type TcfDocumentStorage,
  setTcfDocumentStorageForTests,
} from "../lib/tcfDocumentStorage.js";
import type { AuthUser } from "../middleware/auth.js";
import { recordCollection } from "./commissionCollectionService.js";
import { recordAppraisalCredit, recordFinancialAdjustment } from "./financeWorkflowService.js";
import { progressSalesBooking } from "./salesBookingService.js";
import { createTransactionClosureService } from "./transactionClosureService.js";

const database = "propninja_tcf_module_test";
const orgId = SINGLE_TENANT_ORG_ID;
const adminId = "00000000-0000-4000-8000-00000000a001";
const managerAId = "00000000-0000-4000-8000-00000000a002";
const managerBId = "00000000-0000-4000-8000-00000000a003";
const agentAId = "00000000-0000-4000-8000-00000000a004";
const agentBId = "00000000-0000-4000-8000-00000000a005";
const outsiderId = "00000000-0000-4000-8000-00000000a006";
const projectId = "00000000-0000-4000-8000-00000000a010";
const leadAId = "00000000-0000-4000-8000-00000000a011";
const leadBId = "00000000-0000-4000-8000-00000000a012";
const bookingAId = "00000000-0000-4000-8000-00000000a021";
const bookingCancelledId = "00000000-0000-4000-8000-00000000a022";

function repoRoot() {
  const fromApi = path.resolve(process.cwd(), "../..");
  if (fs.existsSync(path.join(fromApi, "packages/db/migrations"))) return fromApi;
  return process.cwd();
}

function secret(name: string) {
  const file = path.join("D:/Development/PostgreSQL/CRM-Test/secrets", name);
  if (!fs.existsSync(file)) return null;
  const value = fs.readFileSync(file, "utf8").trim();
  return value.length > 0 ? value : null;
}

function urlFor(role: "runner" | "admin", databaseName: string) {
  const password = secret(role === "runner" ? "runner.pwd" : "admin.pwd");
  if (!password) return null;
  const user = role === "runner" ? "propninja_test_runner" : "propninja_test_admin";
  return `postgresql://${user}:${encodeURIComponent(password)}@127.0.0.1:5434/${databaseName}`;
}

const runnerUrl = urlFor("runner", database);
const adminUrl = urlFor("admin", "postgres");

function user(id: string, role: AuthUser["role"], name: string): AuthUser {
  return {
    id,
    role,
    email: `${name}@example.com`,
    name,
    orgId,
    isFirstLogin: false,
  };
}

const admin = user(adminId, "admin", "TCF Admin");
const managerA = user(managerAId, "manager", "Manager A");
const managerB = user(managerBId, "manager", "Manager B");
const agentA = user(agentAId, "agent", "Agent A");
const outsider = user(outsiderId, "agent", "Outsider");

function form(net: string, patch: Record<string, unknown> = {}) {
  return {
    submissionKey: "",
    segment: "Primary",
    channel: "Direct",
    currency: "INR",
    productName: "Nikoo",
    projectId,
    developerName: "Accept Developer",
    dealClosureDate: "2026-03-15",
    coolOffEndDate: "2026-03-20",
    bookingDate: "2026-03-01",
    property: {
      property: "Apartment",
      sizeSqm: "80",
      towerUnit: "A-101",
      floorNo: "1",
      purpose: "Residence",
      grossValue: "5000000",
      totalConsideration: "5000000",
    },
    client: {
      crmLeadId: leadAId,
      primaryApplicant: "Buyer One",
      mobile: "9876543210",
      email: "buyer@example.com",
      alternateMobile: "9123456780",
      alternateEmail: "buyer.alt@example.com",
      permanent: {
        address: "12 MG Road",
        country: "India",
        state: "KA",
        city: "Bengaluru",
        zip: "560001",
      },
    },
    payment: {
      bookingAmount: "100000",
      chequeDetails: "RTGS-1",
      bankName: "Test Bank",
      bankingDate: "2026-03-16",
      baseCommission: "250000.00",
      developerCommissionPercent: "5.00",
      netRevenue: net,
      convertible: false,
      invoiceStatus: "not_raised",
    },
    shares: [] as { userId: string; employeeName: string; sharePercent: string }[],
    documents: [],
    ...patch,
  };
}

const amounts = Array.from({ length: 50 }, (_, index) => {
  const sequence = index + 1;
  const net = (1000 + sequence * 25).toFixed(2);
  return { sequence, net };
});

describe.sequential.skipIf(!runnerUrl || !adminUrl)("tcf module persistence", () => {
  let sql: postgres.Sql;
  let db: ReturnType<typeof createDb>;
  let service: ReturnType<typeof createTransactionClosureService>;
  const memory = new Map<string, { bytes: Buffer; contentType: string }>();

  beforeAll(async () => {
    const adminDb = postgres(adminUrl!, { max: 1 });
    await adminDb`
      select pg_terminate_backend(pid)
      from pg_stat_activity
      where datname = ${database} and pid <> pg_backend_pid()
    `;
    await adminDb.unsafe(`drop database if exists ${database}`);
    await adminDb.unsafe(`create database ${database} owner propninja_test_runner`);
    await adminDb.end();

    const migrating = postgres(runnerUrl!, { max: 1 });
    await migrate(drizzle(migrating), {
      migrationsFolder: path.join(repoRoot(), "packages/db/migrations"),
    });
    await migrating.end();
    sql = postgres(runnerUrl!, { max: 1 });
    const [identity] = await sql<{ db: string; role: string; port: number }[]>`
      select current_database() as db, current_user as role, inet_server_port() as port
      from pg_roles where rolname = current_user
    `;
    expect(identity?.db).toBe(database);
    expect(identity?.db.endsWith("_test")).toBe(true);
    expect(identity?.role).toBe("propninja_test_runner");
    expect(Number(identity?.port)).toBe(5434);

    await sql`
      insert into organizations (id, name, slug)
      values (${orgId}, 'TCF Test Org', 'tcf-test-org')
    `;
    await sql`
      insert into users (id, org_id, username, email, name, role, reporting_to_id) values
        (${adminId}, ${orgId}, 'tcf-admin', 'tcf-admin@example.com', 'TCF Admin', 'admin', null),
        (${managerAId}, ${orgId}, 'tcf-manager-a', 'tcf-manager-a@example.com', 'Manager A', 'manager', null),
        (${managerBId}, ${orgId}, 'tcf-manager-b', 'tcf-manager-b@example.com', 'Manager B', 'manager', null),
        (${agentAId}, ${orgId}, 'tcf-agent-a', 'tcf-agent-a@example.com', 'Agent A', 'agent', ${managerAId}),
        (${agentBId}, ${orgId}, 'tcf-agent-b', 'tcf-agent-b@example.com', 'Agent B', 'agent', ${managerAId}),
        (${outsiderId}, ${orgId}, 'tcf-outsider', 'tcf-outsider@example.com', 'Outsider', 'agent', ${managerBId})
    `;
    await sql`
      insert into projects (id, org_id, name, project_type, builder_name)
      values (${projectId}, ${orgId}, 'Nikoo', 'residential', 'Accept Developer')
    `;
    await sql`
      insert into leads (id, org_id, lead_code, first_name, last_name, phone, email, assigned_to) values
        (${leadAId}, ${orgId}, 'TCF-A', 'Buyer', 'One', '9876543210', 'buyer@example.com', ${agentAId}),
        (${leadBId}, ${orgId}, 'TCF-B', 'Buyer', 'Two', '9123456780', 'two@example.com', ${agentAId})
    `;
    await sql`
      insert into sales_bookings (
        id, org_id, lead_id, project_id, unit_reference, configuration, booking_date,
        sale_value_rs, booking_amount_rs, status, submission_key,
        created_by_user_id, created_by_name, sales_owner_user_id, sales_owner_name
      ) values
        (${bookingAId}, ${orgId}, ${leadAId}, ${projectId}, 'A-101', '2 BHK', '2026-03-01',
          5000000, 100000, 'booked', 'tcf-booking-a', ${adminId}, 'TCF Admin', ${agentAId}, 'Agent A'),
        (${bookingCancelledId}, ${orgId}, ${leadBId}, ${projectId}, 'B-202', '3 BHK', '2026-02-01',
          2500000, 50000, 'booked', 'tcf-booking-cancelled', ${adminId}, 'TCF Admin', ${agentAId}, 'Agent A')
    `;
    db = createDb(runnerUrl!);
    service = createTransactionClosureService(db);
    const storage: TcfDocumentStorage = {
      async put(objectKey, bytes, contentType) {
        if (bytes.toString() === "not-uploaded") throw new Error("storage failed");
        memory.set(objectKey, { bytes, contentType });
      },
      async read(objectKey) {
        const stored = memory.get(objectKey);
        if (!stored) throw new Error("missing");
        return { kind: "bytes", bytes: stored.bytes, contentType: stored.contentType };
      },
    };
    setTcfDocumentStorageForTests(storage);
  }, 180000);

  afterAll(async () => {
    setTcfDocumentStorageForTests(null);
    if (db) await db.$client.end();
    if (sql) await sql.end();
    if (!adminUrl) return;
    const adminDb = postgres(adminUrl, { max: 1 });
    await adminDb`
      select pg_terminate_backend(pid)
      from pg_stat_activity
      where datname = ${database} and pid <> pg_backend_pid()
    `;
    await adminDb.unsafe(`drop database if exists ${database}`);
    await adminDb.end();
  }, 60000);

  it.each(amounts)("persists closure $sequence at $net", async ({ sequence, net }) => {
    const created = await service.create(agentA, {
      ...form(net),
      submissionKey: `amount-${sequence}`,
      property: { ...form(net).property, towerUnit: `U-${sequence}` },
    });
    const [row] = await sql<{ net_revenue: string; share: string; owner: string }[]>`
      select c.net_revenue::text as net_revenue, s.share_percent::text as share, s.user_id as owner
      from transaction_closures c
      join transaction_closure_shares s on s.tcf_id = c.id
      where c.id = ${created.id}
    `;
    expect(row?.net_revenue).toBe(net);
    expect(row?.share).toBe("100.00");
    expect(row?.owner).toBe(agentAId);
    expect(created.bookingId).toBeNull();
  });

  it("accepts the first valid submission and keeps one row on retry", async () => {
    const payload = form("1250.50", { submissionKey: "first-valid" });
    payload.payment = { ...payload.payment, netRevenue: "1,250.50" };
    const created = await service.create(agentA, payload);
    const retried = await service.create(agentA, payload);
    expect(retried.id).toBe(created.id);
    const submitted = await service.submit(agentA, created.id);
    const submittedAgain = await service.submit(agentA, created.id);
    expect(submitted.status).toBe("pending_approval");
    expect(submittedAgain.status).toBe("pending_approval");
    const [row] = await sql<{ net_revenue: string; total: number }[]>`
      select net_revenue::text as net_revenue,
        (select count(*)::int from transaction_closures where form->>'submissionKey' = 'first-valid') as total
      from transaction_closures where id = ${created.id}
    `;
    expect(row?.net_revenue).toBe("1250.50");
    expect(row?.total).toBe(1);
  });

  it("rejects an invalid commission without inserting a row", async () => {
    const [before] = await sql<
      { total: number }[]
    >`select count(*)::int as total from transaction_closures`;
    await expect(
      service.create(agentA, form("-10", { submissionKey: "negative" })),
    ).rejects.toThrow(/Net revenue/);
    await expect(service.create(agentA, form("abc", { submissionKey: "text" }))).rejects.toThrow(
      /Net revenue/,
    );
    await expect(
      service.create(
        agentA,
        form("100", {
          payment: { ...form("100").payment, developerCommissionPercent: "140" },
          submissionKey: "percent",
        }),
      ),
    ).rejects.toThrow(/percent/);
    const [after] = await sql<
      { total: number }[]
    >`select count(*)::int as total from transaction_closures`;
    expect(after?.total).toBe(before?.total);
  });

  it("keeps a draft when mandatory fields are missing", async () => {
    const created = await service.create(agentA, {
      submissionKey: "missing-fields",
      payment: { netRevenue: "10" },
    });
    await expect(service.submit(agentA, created.id)).rejects.toThrow(/required/);
    const [row] = await sql<{ status: string }[]>`
      select status from transaction_closures where id = ${created.id}
    `;
    expect(row?.status).toBe("draft");
    expect(created.form.payment.netRevenue).toBe("10.00");
  });

  it("refuses an agent approval and a manager outside the team", async () => {
    const created = await service.create(agentA, form("8000.00", { submissionKey: "perms" }));
    await service.submit(agentA, created.id);
    await expect(service.decide(agentA, created.id, "approved")).rejects.toThrow(/admin/i);
    await expect(service.decide(managerA, created.id, "approved")).rejects.toThrow(/admin/i);
    const hidden = await service.list(managerB, { page: 1, pageSize: 100 });
    expect(hidden.items.some((item) => item.id === created.id)).toBe(false);
    const visible = await service.list(managerA, { page: 1, pageSize: 100 });
    expect(visible.items.some((item) => item.id === created.id)).toBe(true);
    await expect(service.get(outsider, created.id)).rejects.toThrow(/cannot view/i);
    const [row] = await sql<{ status: string }[]>`
      select status from transaction_closures where id = ${created.id}
    `;
    expect(row?.status).toBe("pending_approval");
  });

  it("masks manager contact without wiping the stored number", async () => {
    const created = await service.create(managerA, form("9000.00", { submissionKey: "mask" }));
    const hidden = redactManagerCustomerView(managerA, await service.get(managerA, created.id));
    expect(hidden.clientMobile).toBeNull();
    expect(hidden.form.client.mobile).toBeNull();
    expect(hidden.form.client.alternateMobile).toBeNull();
    expect(hidden.form.client.alternateEmail).toBeNull();
    expect(hidden.form.client.primaryApplicant).toBe("Buyer One");
    const wiped = structuredClone(created.form);
    wiped.client.mobile = "";
    wiped.client.alternateMobile = "";
    wiped.client.email = "";
    wiped.submissionKey = "mask";
    await service.update(managerA, created.id, wiped);
    const [stored] = await sql<{ client_mobile: string; mobile: string }[]>`
      select client_mobile, form #>> '{client,mobile}' as mobile
      from transaction_closures where id = ${created.id}
    `;
    expect(stored?.client_mobile).toBe("9876543210");
    expect(stored?.mobile).toBe("9876543210");
  });

  it("keeps the booking owner after lead reassignment and ignores a cancelled booking", async () => {
    const created = await service.create(
      admin,
      form("15000.00", { submissionKey: "booking-link", bookingId: bookingAId, shares: [] }),
    );
    expect(created.bookingId).toBe(bookingAId);
    expect(created.form.bookingOwnerUserId).toBe(agentAId);
    const [shareBefore] = await sql<{ user_id: string; share_percent: string }[]>`
      select user_id, share_percent::text as share_percent
      from transaction_closure_shares where tcf_id = ${created.id}
    `;
    expect(shareBefore?.user_id).toBe(agentAId);
    expect(shareBefore?.share_percent).toBe("100.00");
    await sql`update leads set assigned_to = ${agentBId} where id = ${leadAId}`;
    const [bookingOwner] = await sql<{ sales_owner_user_id: string }[]>`
      select sales_owner_user_id from sales_bookings where id = ${bookingAId}
    `;
    const [shareAfter] = await sql<{ user_id: string }[]>`
      select user_id from transaction_closure_shares where tcf_id = ${created.id}
    `;
    expect(bookingOwner?.sales_owner_user_id).toBe(agentAId);
    expect(shareAfter?.user_id).toBe(agentAId);
    await expect(
      service.create(
        admin,
        form("10.00", { submissionKey: "booking-again", bookingId: bookingAId }),
      ),
    ).rejects.toThrow(/already has a closure/);
    await progressSalesBooking(db, { id: adminId, role: "admin" }, bookingCancelledId, {
      status: "cancelled",
      reason: "Buyer withdrew",
    });
    const [beforeNet] = await sql<{ net_revenue: string }[]>`
      select net_revenue::text as net_revenue from transaction_closures where id = ${created.id}
    `;
    await expect(
      service.create(
        admin,
        form("10.00", { submissionKey: "cancelled-link", bookingId: bookingCancelledId }),
      ),
    ).rejects.toThrow(/cancelled/);
    const [afterNet] = await sql<{ net_revenue: string }[]>`
      select net_revenue::text as net_revenue from transaction_closures where id = ${created.id}
    `;
    expect(afterNet?.net_revenue).toBe(beforeNet?.net_revenue);
    expect(afterNet?.net_revenue).toBe("15000.00");
  });

  it("records partial, full, and delayed collection without a second payout", async () => {
    const created = await service.create(agentA, form("1000.00", { submissionKey: "collect" }));
    await service.submit(agentA, created.id);
    const approved = await service.decide(admin, created.id, "approved");
    expect(approved.status).toBe("approved");
    await expect(service.setInvoice(agentA, created.id, "collected")).rejects.toThrow(/admin/i);
    await service.setInvoice(admin, created.id, "raised");
    const partial = await recordCollection(db, admin, {
      tcfId: created.id,
      amountRs: 400,
      collectedOn: "2026-05-02",
      idempotencyKey: "collect-partial",
    });
    const replay = await recordCollection(db, admin, {
      tcfId: created.id,
      amountRs: 400,
      collectedOn: "2026-05-02",
      idempotencyKey: "collect-partial",
    });
    expect(replay.id).toBe(partial.id);
    expect(replay.replay).toBe(true);
    await recordCollection(db, admin, {
      tcfId: created.id,
      amountRs: 600,
      collectedOn: "2026-06-18",
      idempotencyKey: "collect-rest",
    });
    await expect(
      recordCollection(db, admin, {
        tcfId: created.id,
        amountRs: 1,
        collectedOn: "2026-06-19",
        idempotencyKey: "collect-over",
      }),
    ).rejects.toThrow(/exceeds|not recorded/i);
    await expect(
      recordCollection(db, agentA, {
        tcfId: created.id,
        amountRs: 1,
        collectedOn: "2026-06-19",
        idempotencyKey: "collect-agent",
      }),
    ).rejects.toThrow(/cannot record/i);
    const [sum] = await sql<{ paid: string }[]>`
      select coalesce(sum(amount_rs), 0)::text as paid
      from commission_collections where tcf_id = ${created.id}
    `;
    expect(sum?.paid).toBe("1000.00");
    const deals = await loadIncentiveDeals(db);
    const deal = deals.find((item) => item.id === created.id);
    expect(deal?.netRevenue).toBe(1000);
    expect(deal?.collectedFraction).toBe(1);
  });

  it("matches the approved incentive and appraisal engine for the stored closure", async () => {
    const created = await service.create(
      agentA,
      form("600000.00", {
        submissionKey: "incentive",
        payment: { ...form("600000.00").payment, convertible: false },
        shares: [{ userId: agentAId, employeeName: "Agent A", sharePercent: "100" }],
      }),
    );
    await service.submit(agentA, created.id);
    await service.decide(admin, created.id, "approved");
    await service.setInvoice(admin, created.id, "collected");
    const slab = slabIncentive({
      achievedNr: 600000,
      monthlyBasic: 100000,
      multiplier: 5,
      tillRate: 0.05,
      aboveRate: 0.15,
    });
    expect(slab.incentive).toBe(40000);
    const split = splitEsop(slab.incentive);
    expect(split.cash).toBe(32000);
    expect(split.esop).toBe(8000);
    const convertible = slabIncentive({
      achievedNr: 600000,
      monthlyBasic: 100000,
      multiplier: 5,
      tillRate: 0.05,
      aboveRate: 0.15,
      convertibleNr: 600000,
    });
    expect(convertible.incentive).toBe(30000);
    const mixed = slabIncentive({
      achievedNr: 700000,
      monthlyBasic: 100000,
      multiplier: 5,
      tillRate: 0.05,
      aboveRate: 0.15,
      convertibleNr: 100000,
    });
    expect(mixed.incentive).toBe(52142.86);
    const payout = summarizeAgentIncentive({
      agentId: agentAId,
      band: "NE",
      monthlyBasic: 100000,
      deals: [
        {
          id: created.id,
          tcfCode: created.tcfCode,
          status: "approved",
          invoiceStatus: "collected",
          netRevenue: 600000,
          collectedFraction: 1,
          releaseBlocked: false,
          convertible: false,
          bookingId: null,
          closedOn: "2026-03-15",
          shares: [{ userId: agentAId, sharePercent: 100 }],
        },
      ],
    });
    expect(payout.earned).toBe(40000);
    expect(payout.cash).toBe(32000);
    expect(payout.esop).toBe(8000);
    const shared = summarizeAgentIncentive({
      agentId: agentAId,
      band: "N1",
      monthlyBasic: 100000,
      deals: [
        {
          id: "shared",
          tcfCode: "SHARED",
          status: "approved",
          invoiceStatus: "collected",
          netRevenue: 600000,
          collectedFraction: 1,
          convertible: false,
          closedOn: "2026-03-15",
          shares: [
            { userId: agentAId, sharePercent: 50 },
            { userId: agentBId, sharePercent: 50 },
          ],
        },
      ],
      team: [
        {
          userId: agentBId,
          monthlyBasic: 100000,
          deals: [
            {
              id: "member",
              tcfCode: "MEMBER",
              status: "approved",
              invoiceStatus: "collected",
              netRevenue: 600001,
              collectedFraction: 1,
              convertible: false,
              closedOn: "2026-03-15",
              shares: [{ userId: agentBId, sharePercent: 100 }],
            },
          ],
        },
      ],
    });
    expect(shared.n1TeamKicker).toBe(2500);
    expect(splitEsop(shared.n1TeamKicker)).toEqual({ cash: 2000, esop: 500 });
    expect(
      appraisalContribution(
        [
          {
            agentId: agentAId,
            status: "approved",
            invoiceStatus: "raised",
            sharePercent: 100,
            bookingOwnerId: agentAId,
            credited: false,
          },
        ],
        agentAId,
      ).countedUnits,
    ).toBe(0);
    expect(
      appraisalContribution(
        [
          {
            agentId: agentAId,
            status: "approved",
            invoiceStatus: "collected",
            sharePercent: 50,
            bookingOwnerId: agentAId,
            credited: true,
          },
        ],
        agentAId,
      ),
    ).toEqual({ countedSales: 1, countedUnits: 1, sharedPending: 0 });
    const [stored] = await sql<{ net_revenue: string }[]>`
      select net_revenue::text as net_revenue from transaction_closures where id = ${created.id}
    `;
    expect(stored?.net_revenue).toBe("600000.00");
  });

  it("stores one shared split and one adjustment without rewriting the closure", async () => {
    const created = await service.create(agentA, {
      ...form("2000.00", { submissionKey: "shared" }),
      shares: [
        { userId: agentAId, employeeName: "Agent A", sharePercent: "60" },
        { userId: agentBId, employeeName: "Agent B", sharePercent: "40" },
      ],
    });
    const shares = await sql<{ user_id: string; share_percent: string }[]>`
      select user_id, share_percent::text as share_percent
      from transaction_closure_shares where tcf_id = ${created.id}
      order by share_percent desc
    `;
    expect(shares).toEqual([
      { user_id: agentAId, share_percent: "60.00" },
      { user_id: agentBId, share_percent: "40.00" },
    ]);
    await service.submit(agentA, created.id);
    await service.decide(admin, created.id, "approved");
    await expect(
      recordFinancialAdjustment(db, agentA, {
        sourceTable: "transaction_closures",
        sourceId: created.id,
        amountRs: -100,
        reason: "Short collection",
        idempotencyKey: "adj-agent",
      }),
    ).rejects.toThrow(/admin/i);
    const adjustment = await recordFinancialAdjustment(db, admin, {
      sourceTable: "transaction_closures",
      sourceId: created.id,
      amountRs: -100,
      reason: "Short collection",
      idempotencyKey: "adj-1",
    });
    expect(adjustment.status).toBe("pending_approval");
    const [row] = await sql<{ net_revenue: string; amount: string }[]>`
      select c.net_revenue::text as net_revenue, a.amount_rs::text as amount
      from transaction_closures c
      join financial_adjustments a on a.source_id = c.id
      where c.id = ${created.id}
    `;
    expect(row?.net_revenue).toBe("2000.00");
    expect(row?.amount).toBe("-100.00");
  });

  it("does not keep a dangling document name when storage fails", async () => {
    const created = await service.create(agentA, form("50.00", { submissionKey: "docs" }));
    await expect(
      service.attachDocument(agentA, created.id, {
        fileName: "fail.pdf",
        bytes: Buffer.from("not-uploaded"),
        contentType: "application/pdf",
        category: "booking",
      }),
    ).rejects.toThrow(/storage failed|not recorded|document/i);
    const [row] = await sql<{ docs: unknown }[]>`
      select form->'documents' as docs from transaction_closures where id = ${created.id}
    `;
    expect(row?.docs).toEqual([]);
    const uploaded = await service.attachDocument(agentA, created.id, {
      fileName: "booking.pdf",
      bytes: Buffer.from("pdf-bytes"),
      contentType: "application/pdf",
      category: "booking",
    });
    const key = uploaded.form.documents[0]?.storageKey ?? "";
    expect(key).not.toBe("");
    const read = await service.readDocument(agentA, created.id, key);
    expect(read.stored.kind).toBe("bytes");
    if (read.stored.kind === "bytes") expect(read.stored.bytes.toString()).toBe("pdf-bytes");
    await expect(service.readDocument(outsider, created.id, key)).rejects.toThrow(/cannot view/i);
  });

  it("serializes two concurrent creates of the same submission", async () => {
    const payload = form("77.00", { submissionKey: "concurrent" });
    const [first, second] = await Promise.all([
      service.create(agentA, payload),
      service.create(agentA, payload),
    ]);
    expect(first.id).toBe(second.id);
    const [count] = await sql<{ total: number }[]>`
      select count(*)::int as total from transaction_closures
      where form->>'submissionKey' = 'concurrent'
    `;
    expect(count?.total).toBe(1);
  });
});
