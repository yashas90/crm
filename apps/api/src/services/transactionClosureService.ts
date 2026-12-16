import { randomUUID } from "node:crypto";
import {
  transactionClosureEvents,
  transactionClosureShares,
  transactionClosures,
  users,
} from "@propninja/db";
import { and, desc, eq, exists, ilike, inArray, or, sql } from "drizzle-orm";
import { ZodError } from "zod";
import { SINGLE_TENANT_ORG_ID } from "../lib/constants.js";
import { sqlRows } from "../lib/contactPool/sql.js";
import type { Database } from "../lib/db.js";
import { badRequest, forbidden, notFound } from "../lib/errors.js";
import { isMaskedPhoneDisplay } from "../lib/leadMasking.js";
import { logger } from "../lib/logger.js";
import { putTcfDocument, readTcfDocument, tcfObjectKey } from "../lib/tcfDocumentStorage.js";
import {
  type TcfFormInput,
  parseOptionalMoney,
  parseOptionalPercent,
  readTcfForm,
  submitErrors,
} from "../lib/validators/transactionClosures.js";
import type { AuthUser } from "../middleware/auth.js";
import { onLeaderboardDealChanged } from "./leaderboardService.js";
import { createNotificationService } from "./notificationService.js";
import { createReportingHierarchyService } from "./reportingHierarchyService.js";

type Status = "draft" | "pending_approval" | "approved" | "rejected";
type SqlDb = Database;

const CONTACT_KEYS = ["mobile", "email", "alternateMobile", "alternateEmail"] as const;
const DOCUMENT_TYPES = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);
const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

function parseForm(input: unknown) {
  try {
    return readTcfForm(input);
  } catch (error) {
    if (error instanceof ZodError) throw badRequest("The TCF form is incomplete or invalid");
    throw error;
  }
}

function moneyColumn(label: string, value: string) {
  const parsed = parseOptionalMoney(value);
  if (parsed === "invalid") throw badRequest(`${label} must be a zero or positive number`);
  return parsed ?? "0.00";
}

function assertAmounts(form: TcfFormInput) {
  moneyColumn("Net revenue", form.payment.netRevenue);
  moneyColumn("Developer commission", form.payment.baseCommission);
  moneyColumn("Tax amount", form.payment.taxAmount);
  moneyColumn("Booking amount", form.payment.bookingAmount);
  moneyColumn("Property sale value", form.property.grossValue);
  moneyColumn("Total consideration", form.property.totalConsideration);
  const percent = parseOptionalPercent(form.payment.developerCommissionPercent);
  if (percent === "invalid") {
    throw badRequest("Developer commission percent must be from 0 to 100");
  }
}

function withheldContact(value: string) {
  const trimmed = value.trim();
  return !trimmed || trimmed.includes("***") || isMaskedPhoneDisplay(trimmed);
}

function preserveManagerContact(previous: TcfFormInput, next: TcfFormInput) {
  const client = { ...next.client };
  for (const key of CONTACT_KEYS) {
    if (withheldContact(client[key] ?? "")) client[key] = previous.client[key] ?? "";
  }
  const coApplicants = next.coApplicants.map((person, index) => {
    const prior = previous.coApplicants[index];
    if (!prior) return person;
    return {
      ...person,
      mobile: withheldContact(person.mobile) ? prior.mobile : person.mobile,
      email: withheldContact(person.email) ? prior.email : person.email,
    };
  });
  return { ...next, client, coApplicants };
}

function assertDocuments(previous: TcfFormInput, next: TcfFormInput) {
  for (const document of next.documents) {
    if (!document.fileName.trim() || document.storageKey.trim()) continue;
    const historical = previous.documents.some(
      (saved) => saved.fileName === document.fileName && !saved.storageKey.trim(),
    );
    if (!historical) throw badRequest("Upload the document before saving its name");
  }
}

function dateOrNull(value: string) {
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, 10) : null;
}

function headerFromForm(form: TcfFormInput, bookingId: string | null) {
  return {
    segment: form.segment.trim() || null,
    channel: form.channel.trim() || null,
    currency: form.currency.trim() || "INR",
    coolOffEndDate: dateOrNull(form.coolOffEndDate),
    productName: form.productName.trim() || null,
    dealClosureDate: dateOrNull(form.dealClosureDate),
    clientAccess: form.clientAccess,
    initialPaymentVerified: form.initialPaymentVerified,
    invoiceStatus: form.payment.invoiceStatus,
    netRevenue: moneyColumn("Net revenue", form.payment.netRevenue),
    convertible: form.payment.convertible,
    bookingId,
    primaryApplicant: form.client.primaryApplicant.trim() || null,
    clientMobile: form.client.mobile.trim() || null,
    form: form as unknown as Record<string, unknown>,
  };
}

function causes(error: unknown) {
  const seen = new Set<unknown>();
  const chain: object[] = [];
  let current = error;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    chain.push(current);
    current = "cause" in current ? (current as { cause?: unknown }).cause : undefined;
  }
  return chain;
}

function isUniqueViolation(error: unknown) {
  return causes(error).some((item) => "code" in item && item.code === "23505");
}

async function nextCode(db: SqlDb) {
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const prefix = `TCF-${stamp}-`;
  await db.execute(
    sql`select pg_advisory_xact_lock(hashtext(${`tcf:${SINGLE_TENANT_ORG_ID}:${prefix}`}))`,
  );
  const rows = sqlRows(
    await db.execute(sql`
      select tcf_code
      from transaction_closures
      where org_id = ${SINGLE_TENANT_ORG_ID}::uuid
        and tcf_code like ${`${prefix}%`}
      order by tcf_code desc
      limit 1
    `),
  );
  const last = String(rows[0]?.tcf_code ?? "");
  const suffix = Number(last.slice(prefix.length));
  const sequence = Number.isInteger(suffix) && suffix > 0 ? suffix + 1 : 1;
  return `${prefix}${String(sequence).padStart(4, "0")}`;
}

async function loadShares(db: SqlDb, tcfId: string) {
  return db
    .select()
    .from(transactionClosureShares)
    .where(eq(transactionClosureShares.tcfId, tcfId));
}

async function replaceShares(db: SqlDb, tcfId: string, form: TcfFormInput) {
  const rows = form.shares
    .filter((share) => share.employeeName.trim())
    .map((share) => {
      const percent = Number(share.sharePercent || 0);
      if (!Number.isFinite(percent) || percent < 0 || percent > 100) {
        throw badRequest("Each share must be between 0 and 100");
      }
      return {
        tcfId,
        userId: share.userId || null,
        employeeName: share.employeeName.trim(),
        sharePercent: percent.toFixed(2),
      };
    });
  const total = rows.reduce((sum, share) => sum + Number(share.sharePercent), 0);
  if (total > 100.001) throw badRequest("Share percentages cannot exceed 100");
  await db.delete(transactionClosureShares).where(eq(transactionClosureShares.tcfId, tcfId));
  if (rows.length > 0) {
    await db.insert(transactionClosureShares).values(rows);
  }
}

async function addEvent(db: SqlDb, tcfId: string, actorId: string, action: string, note?: string) {
  await db.insert(transactionClosureEvents).values({
    tcfId,
    actorId,
    action,
    note: note ?? null,
  });
}

function present(
  row: typeof transactionClosures.$inferSelect,
  shares: (typeof transactionClosureShares.$inferSelect)[],
  events: (typeof transactionClosureEvents.$inferSelect)[],
) {
  const form = readTcfForm(row.form);
  form.shares = shares.map((share) => ({
    userId: share.userId,
    employeeName: share.employeeName,
    sharePercent: share.sharePercent,
  }));
  form.payment.invoiceStatus = row.invoiceStatus as TcfFormInput["payment"]["invoiceStatus"];
  form.payment.convertible = row.convertible;
  form.payment.netRevenue = row.netRevenue;
  if (row.bookingId) form.bookingId = row.bookingId;
  const counted = row.status === "approved" ? "eligible" : "not_counted";
  return {
    ...row,
    form,
    shares,
    events,
    incentiveEligible: counted === "eligible",
    incentiveStatus: counted,
    incentiveNote:
      row.status === "approved"
        ? row.invoiceStatus === "collected"
          ? "Approved and collected. Included in earned incentive."
          : "Approved. Incentive stays provisional until the invoice is collected."
        : "Incentive is counted only after an admin approves this TCF.",
  };
}

async function getRow(db: SqlDb, id: string) {
  const [row] = await db
    .select()
    .from(transactionClosures)
    .where(and(eq(transactionClosures.id, id), eq(transactionClosures.orgId, SINGLE_TENANT_ORG_ID)))
    .limit(1);
  if (!row) throw notFound("Transaction closure not found");
  return row;
}

async function refreshLeaderboard(db: SqlDb, tcfId: string, announce: boolean) {
  try {
    await onLeaderboardDealChanged(db, tcfId, announce);
  } catch (err) {
    logger.warn("Leaderboard refresh after a collected deal failed", {
      tcfId,
      err: err instanceof Error ? err.message : String(err),
    });
  }
}

function assertCanEdit(user: AuthUser, row: typeof transactionClosures.$inferSelect) {
  if (row.status === "pending_approval" || row.status === "approved") {
    throw badRequest("This TCF is locked. Reject it before editing, or update the invoice only.");
  }
  if (user.role !== "admin" && row.createdBy !== user.id) {
    throw forbidden("You can only edit your own draft");
  }
}

type BookingLink = {
  id: string;
  status: string;
  ownerId: string;
  ownerName: string;
  leadId: string;
  projectId: string;
  projectName: string;
  developerName: string;
  bookingDate: string;
  saleValue: string;
  bookingAmount: string;
  unitReference: string;
  configuration: string;
  customerName: string;
};

async function loadBooking(db: SqlDb, bookingId: string): Promise<BookingLink> {
  let rows: Record<string, unknown>[];
  try {
    rows = sqlRows(
      await db.execute(sql`
        select b.id, b.status, b.sales_owner_user_id, b.sales_owner_name, b.lead_id, b.project_id,
          b.booking_date::text as booking_date, b.sale_value_rs::text as sale_value_rs,
          b.booking_amount_rs::text as booking_amount_rs, b.unit_reference, b.configuration,
          p.name as project_name, p.builder_name as developer_name,
          trim(both ' ' from coalesce(l.first_name, '') || ' ' || coalesce(l.last_name, '')) as customer_name
        from sales_bookings b
        left join projects p on p.id = b.project_id
        left join leads l on l.id = b.lead_id
        where b.id = ${bookingId}::uuid and b.org_id = ${SINGLE_TENANT_ORG_ID}::uuid
        limit 1
      `),
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes("sales_bookings")) {
      throw badRequest("Booking records are not available");
    }
    throw error;
  }
  const row = rows[0];
  if (!row) throw badRequest("Booking was not found");
  return {
    id: String(row.id),
    status: String(row.status),
    ownerId: String(row.sales_owner_user_id),
    ownerName: String(row.sales_owner_name),
    leadId: String(row.lead_id),
    projectId: String(row.project_id),
    projectName: String(row.project_name ?? ""),
    developerName: String(row.developer_name ?? ""),
    bookingDate: String(row.booking_date ?? "").slice(0, 10),
    saleValue: row.sale_value_rs == null ? "" : String(row.sale_value_rs),
    bookingAmount: row.booking_amount_rs == null ? "" : String(row.booking_amount_rs),
    unitReference: String(row.unit_reference ?? ""),
    configuration: String(row.configuration ?? ""),
    customerName: String(row.customer_name ?? "").trim(),
  };
}

function applyBooking(form: TcfFormInput, booking: BookingLink): TcfFormInput {
  const next: TcfFormInput = {
    ...form,
    bookingId: booking.id,
    bookingOwnerUserId: booking.ownerId,
    bookingOwnerName: booking.ownerName,
    bookingDate: form.bookingDate.trim() || booking.bookingDate,
    developerName: form.developerName.trim() || booking.developerName,
    productName: form.productName.trim() || booking.projectName,
    projectId: form.projectId.trim() || booking.projectId,
    property: { ...form.property },
    client: { ...form.client },
    payment: { ...form.payment },
  };
  if (!next.property.towerUnit.trim() && booking.unitReference) {
    next.property.towerUnit = booking.unitReference;
  }
  if (!next.property.property.trim() && booking.configuration) {
    next.property.property = booking.configuration;
  }
  if (!next.property.grossValue.trim() && booking.saleValue) {
    next.property.grossValue = booking.saleValue;
  }
  if (!next.payment.bookingAmount.trim() && booking.bookingAmount) {
    next.payment.bookingAmount = booking.bookingAmount;
  }
  if (!next.client.crmLeadId.trim()) next.client.crmLeadId = booking.leadId;
  if (!next.client.primaryApplicant.trim() && booking.customerName) {
    next.client.primaryApplicant = booking.customerName;
  }
  return next;
}

async function assertBookingAvailable(db: SqlDb, bookingId: string, currentId?: string) {
  await db.execute(sql`select pg_advisory_xact_lock(hashtext(${`tcf-booking:${bookingId}`}))`);
  const rows = sqlRows(
    await db.execute(sql`
      select id
      from transaction_closures
      where org_id = ${SINGLE_TENANT_ORG_ID}::uuid
        and booking_id = ${bookingId}::uuid
    `),
  );
  if (rows.some((row) => String(row.id) !== currentId)) {
    throw badRequest("This booking already has a closure. Resubmit that closure.");
  }
}

function withDefaultShare(form: TcfFormInput, actor: AuthUser, booking: BookingLink | null) {
  const explicit = form.shares.some(
    (share) => share.employeeName.trim() && Number(share.sharePercent || 0) > 0,
  );
  if (explicit) return form;
  return {
    ...form,
    shares: [
      {
        userId: booking?.ownerId ?? actor.id,
        employeeName: booking?.ownerName || actor.name,
        sharePercent: "100.00",
      },
    ],
  };
}

async function visibleUserIds(db: SqlDb, user: AuthUser) {
  if (user.role === "admin") return null;
  if (user.role === "manager") {
    return createReportingHierarchyService(db).visibleUserIds(user.id, "manager");
  }
  return [user.id];
}

async function assertCanView(
  db: SqlDb,
  user: AuthUser,
  row: typeof transactionClosures.$inferSelect,
) {
  const ids = await visibleUserIds(db, user);
  if (!ids) return;
  if (row.createdBy && ids.includes(row.createdBy)) return;
  const shares = await loadShares(db, row.id);
  if (shares.some((share) => share.userId && ids.includes(share.userId))) return;
  throw forbidden("You cannot view this TCF");
}

export function createTransactionClosureService(db: Database) {
  return {
    async list(
      user: AuthUser,
      query: { status?: Status; search?: string; page: number; pageSize: number },
    ) {
      const filters = [eq(transactionClosures.orgId, SINGLE_TENANT_ORG_ID)];
      const ids = await visibleUserIds(db, user);
      if (ids) {
        const sharedWithTeam = exists(
          db
            .select({ id: transactionClosureShares.id })
            .from(transactionClosureShares)
            .where(
              and(
                eq(transactionClosureShares.tcfId, transactionClosures.id),
                inArray(transactionClosureShares.userId, ids),
              ),
            ),
        );
        const visible = or(inArray(transactionClosures.createdBy, ids), sharedWithTeam);
        if (visible) filters.push(visible);
      }
      if (query.status) filters.push(eq(transactionClosures.status, query.status));
      if (query.search?.trim()) {
        const term = `%${query.search.trim()}%`;
        const search = or(
          ilike(transactionClosures.tcfCode, term),
          ilike(transactionClosures.productName, term),
          ilike(transactionClosures.primaryApplicant, term),
        );
        if (search) filters.push(search);
      }
      const where = and(...filters);
      const [countRow] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(transactionClosures)
        .where(where);
      const rows = await db
        .select()
        .from(transactionClosures)
        .where(where)
        .orderBy(desc(transactionClosures.createdAt))
        .limit(query.pageSize)
        .offset((query.page - 1) * query.pageSize);
      return {
        items: rows.map((row) => present(row, [], [])),
        page: query.page,
        pageSize: query.pageSize,
        total: Number(countRow?.count ?? 0),
      };
    },

    async get(user: AuthUser, id: string) {
      const row = await getRow(db, id);
      await assertCanView(db, user, row);
      const [shares, events] = await Promise.all([
        loadShares(db, id),
        db
          .select()
          .from(transactionClosureEvents)
          .where(eq(transactionClosureEvents.tcfId, id))
          .orderBy(desc(transactionClosureEvents.createdAt)),
      ]);
      return present(row, shares, events);
    },

    async create(user: AuthUser, input: unknown) {
      const parsed = parseForm(input);
      assertAmounts(parsed);
      const submissionKey = parsed.submissionKey.trim();
      const id = await db.transaction(async (tx) => {
        const writer = tx as unknown as SqlDb;
        if (submissionKey) {
          await writer.execute(
            sql`select pg_advisory_xact_lock(hashtext(${`tcf-submit:${user.id}:${submissionKey}`}))`,
          );
          const [existing] = await writer
            .select({ id: transactionClosures.id })
            .from(transactionClosures)
            .where(
              and(
                eq(transactionClosures.orgId, SINGLE_TENANT_ORG_ID),
                eq(transactionClosures.createdBy, user.id),
                sql`${transactionClosures.form}->>'submissionKey' = ${submissionKey}`,
              ),
            )
            .limit(1);
          if (existing) return existing.id;
        }
        let form = parsed;
        let booking: BookingLink | null = null;
        const requestedBooking = parsed.bookingId.trim();
        if (requestedBooking) {
          booking = await loadBooking(writer, requestedBooking);
          if (booking.status === "cancelled") {
            throw badRequest("A cancelled booking cannot be linked to a new closure");
          }
          await assertBookingAvailable(writer, booking.id);
          form = applyBooking(form, booking);
        }
        form = withDefaultShare(form, user, booking);
        assertDocuments({ ...form, documents: [] }, form);
        let row: typeof transactionClosures.$inferSelect | undefined;
        for (let attempt = 0; attempt < 3 && !row; attempt += 1) {
          const code = await nextCode(writer);
          try {
            const inserted = await writer
              .insert(transactionClosures)
              .values({
                orgId: SINGLE_TENANT_ORG_ID,
                tcfCode: code,
                status: "draft",
                createdBy: user.id,
                ...headerFromForm(form, booking?.id ?? null),
              })
              .returning();
            row = inserted[0];
          } catch (error) {
            if (!isUniqueViolation(error) || attempt === 2) throw error;
          }
        }
        if (!row) throw badRequest("Could not create the TCF");
        await replaceShares(writer, row.id, form);
        await addEvent(writer, row.id, user.id, "created");
        return row.id;
      });
      return this.get(user, id);
    },

    async update(user: AuthUser, id: string, input: unknown) {
      const row = await getRow(db, id);
      assertCanEdit(user, row);
      const previous = readTcfForm(row.form);
      let form = parseForm(input);
      if (user.role === "manager") form = preserveManagerContact(previous, form);
      assertAmounts(form);
      assertDocuments(previous, form);
      const lockedBooking = row.bookingId;
      await db.transaction(async (tx) => {
        const writer = tx as unknown as SqlDb;
        const requested = lockedBooking || form.bookingId.trim();
        let booking: BookingLink | null = null;
        if (requested) {
          booking = await loadBooking(writer, requested);
          if (!lockedBooking && booking.status === "cancelled") {
            throw badRequest("A cancelled booking cannot be linked to a new closure");
          }
          if (!lockedBooking) await assertBookingAvailable(writer, booking.id, id);
          form = applyBooking(form, booking);
          if (lockedBooking) form.bookingId = lockedBooking;
        }
        if (!form.shares.some((share) => share.employeeName.trim())) {
          form = withDefaultShare(form, user, booking);
        }
        await writer
          .update(transactionClosures)
          .set({
            ...headerFromForm(form, lockedBooking ?? booking?.id ?? null),
            updatedAt: new Date(),
          })
          .where(eq(transactionClosures.id, id));
        await replaceShares(writer, id, form);
        await addEvent(writer, id, user.id, "updated");
      });
      return this.get(user, id);
    },

    async submit(user: AuthUser, id: string) {
      const row = await getRow(db, id);
      if (user.role !== "admin" && row.createdBy !== user.id) {
        throw forbidden("You can only submit your own TCF");
      }
      if (row.status === "pending_approval") return this.get(user, id);
      if (row.status !== "draft" && row.status !== "rejected") {
        throw badRequest("Only a draft or rejected TCF can be submitted");
      }
      const current = await this.get(user, id);
      const errors = submitErrors(current.form);
      if (errors.length > 0) throw badRequest(errors.join(". "));
      const updated = await db
        .update(transactionClosures)
        .set({
          status: "pending_approval",
          submittedAt: new Date(),
          rejectionReason: null,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(transactionClosures.id, id),
            sql`${transactionClosures.status} in ('draft', 'rejected')`,
          ),
        )
        .returning({ id: transactionClosures.id });
      if (updated.length === 0) {
        const latest = await getRow(db, id);
        if (latest.status === "pending_approval") return this.get(user, id);
        throw badRequest("Only a draft or rejected TCF can be submitted");
      }
      await addEvent(db, id, user.id, "submitted");
      const admins = await db
        .select({ id: users.id })
        .from(users)
        .where(
          and(
            eq(users.orgId, SINGLE_TENANT_ORG_ID),
            eq(users.role, "admin"),
            eq(users.isActive, true),
          ),
        );
      const notifications = createNotificationService(db);
      await Promise.all(
        admins.map((admin) =>
          notifications.createNotification(admin.id, "tcf_submitted", {
            title: "TCF waiting for approval",
            message: `${row.tcfCode} was submitted for approval`,
            tcfId: id,
          }),
        ),
      );
      return this.get(user, id);
    },

    async decide(user: AuthUser, id: string, decision: "approved" | "rejected", reason?: string) {
      if (user.role !== "admin") throw forbidden("Only an admin can approve or reject a TCF");
      const row = await getRow(db, id);
      if (row.status !== "pending_approval") {
        throw badRequest("This TCF is not waiting for approval");
      }
      const updated = await db
        .update(transactionClosures)
        .set({
          status: decision,
          reviewedBy: user.id,
          reviewedAt: new Date(),
          rejectionReason: decision === "rejected" ? (reason ?? "Rejected") : null,
          updatedAt: new Date(),
        })
        .where(
          and(eq(transactionClosures.id, id), eq(transactionClosures.status, "pending_approval")),
        )
        .returning({ id: transactionClosures.id });
      if (updated.length === 0) {
        const latest = await getRow(db, id);
        if (latest.status === decision) return this.get(user, id);
        throw badRequest("This TCF is not waiting for approval");
      }
      await addEvent(db, id, user.id, decision, reason);
      if (decision === "approved" && row.invoiceStatus === "collected") {
        await refreshLeaderboard(db, id, true);
      }
      if (row.createdBy) {
        await createNotificationService(db).createNotification(row.createdBy, "tcf_reviewed", {
          title: decision === "approved" ? "TCF approved" : "TCF rejected",
          message:
            decision === "approved"
              ? `${row.tcfCode} is approved. Incentive stays provisional until the invoice is collected.`
              : `${row.tcfCode} was rejected. ${reason ?? ""}`.trim(),
          tcfId: id,
        });
      }
      return this.get(user, id);
    },

    async setInvoice(
      user: AuthUser,
      id: string,
      invoiceStatus: "not_raised" | "raised" | "collected",
    ) {
      const row = await getRow(db, id);
      if (invoiceStatus === "collected" && user.role !== "admin") {
        throw forbidden("Only an admin can mark a closure collected");
      }
      if (user.role !== "admin" && row.createdBy !== user.id) {
        throw forbidden("You cannot update this invoice");
      }
      if (row.status !== "approved" && user.role !== "admin") {
        throw badRequest("Set the invoice after the TCF is approved");
      }
      const form = readTcfForm(row.form);
      form.payment.invoiceStatus = invoiceStatus;
      await db
        .update(transactionClosures)
        .set({ invoiceStatus, form, updatedAt: new Date() })
        .where(eq(transactionClosures.id, id));
      await addEvent(db, id, user.id, "invoice_updated", invoiceStatus);
      const wasCounted = row.status === "approved" && row.invoiceStatus === "collected";
      const willBeCounted = row.status === "approved" && invoiceStatus === "collected";
      if (wasCounted || willBeCounted) {
        await refreshLeaderboard(db, id, willBeCounted && !wasCounted);
      }
      return this.get(user, id);
    },

    async duplicate(user: AuthUser, id: string) {
      const current = await this.get(user, id);
      const form = {
        ...current.form,
        submissionKey: "",
        bookingId: "",
      };
      return this.create(user, form);
    },

    async attachDocument(
      user: AuthUser,
      id: string,
      file: {
        fileName: string;
        bytes: Buffer;
        contentType: string;
        category?: string;
        documentType?: string;
      },
    ) {
      const row = await getRow(db, id);
      await assertCanView(db, user, row);
      assertCanEdit(user, row);
      const fileName = file.fileName.trim().replace(/[/\\]/g, "");
      if (!fileName) throw badRequest("The document needs a file name");
      if (file.bytes.length === 0) throw badRequest("The document is empty");
      if (file.bytes.length > MAX_DOCUMENT_BYTES) throw badRequest("The document is too large");
      if (!DOCUMENT_TYPES.has(file.contentType)) throw badRequest("Upload a PDF or image");
      const storageKey = randomUUID();
      await putTcfDocument(tcfObjectKey(id, storageKey), file.bytes, file.contentType);
      const form = readTcfForm(row.form);
      form.documents = [
        ...form.documents.filter((document) => document.fileName.trim() || document.storageKey),
        {
          category: file.category?.trim() || "booking",
          documentType: file.documentType?.trim() || "",
          fileName,
          storageKey,
          contentType: file.contentType,
        },
      ];
      await db
        .update(transactionClosures)
        .set({ form, updatedAt: new Date() })
        .where(eq(transactionClosures.id, id));
      await addEvent(db, id, user.id, "document_uploaded", fileName);
      return this.get(user, id);
    },

    async readDocument(user: AuthUser, id: string, storageKey: string) {
      const row = await getRow(db, id);
      await assertCanView(db, user, row);
      const form = readTcfForm(row.form);
      const document = form.documents.find((item) => item.storageKey === storageKey);
      if (!document) throw notFound("Document not found");
      const stored = await readTcfDocument(
        tcfObjectKey(id, storageKey),
        document.contentType || "application/octet-stream",
      );
      return { document, stored };
    },

    async remove(user: AuthUser, id: string) {
      const row = await getRow(db, id);
      if (row.status === "approved" || row.status === "pending_approval") {
        throw badRequest("Approved and pending TCFs cannot be deleted");
      }
      if (user.role !== "admin" && row.createdBy !== user.id) {
        throw forbidden("You can only delete your own draft");
      }
      await db.delete(transactionClosures).where(eq(transactionClosures.id, id));
      return { id };
    },
  };
}
