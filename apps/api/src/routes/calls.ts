import { Hono } from "hono";
import { z } from "zod";
import { normalizeLoggedCall } from "../lib/callOutcomes.js";
import { maskCallPhoneFields, redactManagerCustomerView } from "../lib/leadMasking.js";
import { canEditLead } from "../lib/permissions.js";
import { clearCachesAfterCallMutation } from "../lib/responseCache.js";
import type { AuthUser } from "../middleware/auth.js";
import { callsLogRateLimit } from "../middleware/rateLimit.js";
import { callService } from "../services/callService.js";
import {
  listAssignedCustomerKeys,
  recordCustomerDeviceCalls,
} from "../services/customerDeviceCallService.js";
import {
  callSessionOrigin,
  createDataCentreCallSession,
  submitDataCentreEvidence,
} from "../services/dataCentreCallingService.js";
import { leadService } from "../services/leadService.js";
import {
  PersonalSimCallingError,
  createPersonalSimSession,
  submitPersonalSimEvidence,
} from "../services/personalSimCallingService.js";

export const callsRoute = new Hono();

const callOutcomeSchema = z.enum(["answered", "no_answer", "busy", "left_voicemail"]);

const logCallSchema = z
  .object({
    lead_id: z.string().uuid().optional(),
    leadId: z.string().uuid().optional(),
    phone_number: z.string().min(5).optional(),
    phoneNumber: z.string().min(5).optional(),
    direction: z.enum(["incoming", "outgoing"]).optional(),
    status: z.enum(["completed", "missed", "rejected", "failed"]).optional(),
    started_at: z.string().datetime().optional(),
    ended_at: z.string().datetime().optional(),
    duration_seconds: z.number().int().nonnegative().optional(),
    /** Duration in whole minutes (web-friendly). */
    duration: z.number().positive().optional(),
    outcome: callOutcomeSchema,
    disposition: z.string().min(1).optional(),
    notes: z.string().optional(),
    source: z.enum(["mobile-manual", "mobile-auto", "web-manual", "mobile-dialpad"]).optional(),
  })
  .superRefine((value, ctx) => {
    const phone = value.phone_number ?? value.phoneNumber;
    const hasDuration = value.duration_seconds !== undefined || value.duration !== undefined;

    if (!phone) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "phone_number is required",
        path: ["phone_number"],
      });
    }
    if (!hasDuration) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "duration_seconds or duration is required",
        path: ["duration_seconds"],
      });
    }
  });

const listCallsQuerySchema = z.object({
  user_id: z.string().uuid().optional(),
  lead_id: z.string().uuid().optional(),
  direction: z.enum(["incoming", "outgoing"]).optional(),
  status: z.enum(["completed", "missed", "rejected", "failed"]).optional(),
  outcome: callOutcomeSchema.optional(),
  date_from: z.string().datetime().optional(),
  date_to: z.string().datetime().optional(),
  page: z.coerce.number().min(1).default(1),
  pageSize: z.coerce.number().min(1).max(100).default(20),
});

const summaryQuerySchema = z.object({
  user_id: z.string().uuid().optional(),
  date_from: z.string().datetime().optional(),
  date_to: z.string().datetime().optional(),
});

callsRoute.post("/log", callsLogRateLimit, async (c) => {
  const authUser = c.get("authUser") as AuthUser;
  const body = await c.req.json();
  const parsed = logCallSchema.safeParse(body);

  if (!parsed.success) {
    return c.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid body",
          details: parsed.error.flatten(),
        },
      },
      400,
    );
  }

  const data = parsed.data;
  const leadId = data.lead_id ?? data.leadId;
  const clientPhone = data.phone_number ?? data.phoneNumber!;

  let phoneNumber = clientPhone;
  if (leadId) {
    const lead = await leadService.getLeadById(leadId);
    if (!lead || !canEditLead(authUser, { assignedTo: lead.assignedTo })) {
      return c.json({ ok: false, error: { code: "NOT_FOUND", message: "Lead not found" } }, 404);
    }
    // Prefer DB number so masked display values from clients are never stored.
    phoneNumber = lead.phone ?? clientPhone;
  }

  const durationSeconds = data.duration_seconds ?? Math.round((data.duration ?? 0) * 60);
  const normalized = normalizeLoggedCall({ outcome: data.outcome, durationSeconds });
  const endedAt = data.ended_at ? new Date(data.ended_at) : new Date();
  const startedAt = data.started_at
    ? new Date(data.started_at)
    : new Date(endedAt.getTime() - normalized.durationSeconds * 1000);

  const record = await callService.logCall({
    userId: authUser.id,
    leadId,
    phoneNumber,
    direction: data.direction ?? "outgoing",
    // Outcome is source of truth — ignore client status which often sends "completed" for every dial.
    status: normalized.status,
    startedAt,
    endedAt,
    durationSeconds: normalized.durationSeconds,
    disposition: data.disposition ?? normalized.disposition,
    outcome: normalized.outcome,
    notes: data.notes,
    source: data.source ?? (leadId ? "web-manual" : "mobile-dialpad"),
  });

  // Call counts and New→Pending promote must not wait for report/lead cache TTL (5–10 min).
  clearCachesAfterCallMutation(authUser.id);

  return c.json({ ok: true, data: redactManagerCustomerView(authUser, record) }, 201);
});

// List calls: agents always scoped to own user_id (query user_id ignored);
// managers/admins may filter by user_id.
callsRoute.get("/", async (c) => {
  const authUser = c.get("authUser") as AuthUser;
  const parsed = listCallsQuerySchema.safeParse(c.req.query());

  if (!parsed.success) {
    return c.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid query",
          details: parsed.error.flatten(),
        },
      },
      400,
    );
  }

  const q = parsed.data;
  const userId = authUser.role === "agent" ? authUser.id : q.user_id;
  const result = await callService.listCalls({
    userId,
    leadId: q.lead_id,
    direction: q.direction,
    status: q.status,
    outcome: q.outcome,
    dateFrom: q.date_from ? new Date(q.date_from) : undefined,
    dateTo: q.date_to ? new Date(q.date_to) : undefined,
    page: q.page,
    pageSize: q.pageSize,
  });

  return c.json({
    ok: true,
    data: {
      ...result,
      items: result.items.map((item) => maskCallPhoneFields(authUser, item)),
    },
  });
});

callsRoute.get("/summary", async (c) => {
  const authUser = c.get("authUser") as AuthUser;
  const parsed = summaryQuerySchema.safeParse(c.req.query());

  if (!parsed.success) {
    return c.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid query",
          details: parsed.error.flatten(),
        },
      },
      400,
    );
  }

  const q = parsed.data;
  const userId = authUser.role === "agent" ? authUser.id : q.user_id;
  const summary = await callService.getSummary({
    userId,
    dateFrom: q.date_from ? new Date(q.date_from) : undefined,
    dateTo: q.date_to ? new Date(q.date_to) : undefined,
  });

  return c.json({ ok: true, data: summary });
});

const sessionSchema = z
  .object({
    leadId: z.string().uuid().optional(),
    recordId: z.string().uuid().optional(),
    agentDeviceId: z.string().uuid(),
    installationId: z.string().min(1),
    destination: z.string().min(8),
    simSubscriptionId: z.string().min(1).max(128).optional(),
  })
  .refine((value) => Boolean(value.leadId) !== Boolean(value.recordId), {
    message: "Send a sales lead or a Data Centre contact",
  });

callsRoute.get("/customer-match-keys", async (c) => {
  const authUser = c.get("authUser") as AuthUser;
  if (authUser.role !== "agent") {
    return c.json({ ok: true, data: { keys: [] } });
  }
  const keys = await listAssignedCustomerKeys(authUser.id);
  return c.json({ ok: true, data: { keys } });
});

const customerDeviceSchema = z.object({
  deviceId: z.string().min(1).max(200),
  calls: z
    .array(
      z.object({
        callLogId: z.string().min(1).max(64),
        phoneKey: z.string().min(10).max(16),
        callType: z.number().int(),
        durationSeconds: z.number().int().nonnegative().max(14400),
        startedAt: z.string().datetime(),
      }),
    )
    .max(100),
});

callsRoute.post("/customer-device-evidence", callsLogRateLimit, async (c) => {
  const authUser = c.get("authUser") as AuthUser;
  const parsed = customerDeviceSchema.safeParse(await c.req.json());
  if (!parsed.success) {
    return c.json({ ok: false, error: { code: "VALIDATION_ERROR", message: "Invalid body" } }, 400);
  }
  const data = await recordCustomerDeviceCalls({
    actorUserId: authUser.id,
    deviceId: parsed.data.deviceId,
    calls: parsed.data.calls.map((call) => ({
      ...call,
      startedAt: new Date(call.startedAt),
    })),
  });
  return c.json({ ok: true, data });
});

callsRoute.post("/personal-sim/sessions", async (c) => {
  const authUser = c.get("authUser") as AuthUser;
  const parsed = sessionSchema.safeParse(await c.req.json());
  if (!parsed.success) {
    return c.json({ ok: false, error: { code: "VALIDATION_ERROR", message: "Invalid body" } }, 400);
  }
  try {
    const data = parsed.data.recordId
      ? await createDataCentreCallSession({
          actorUserId: authUser.id,
          recordId: parsed.data.recordId,
          agentDeviceId: parsed.data.agentDeviceId,
          installationId: parsed.data.installationId,
          destination: parsed.data.destination,
          simSubscriptionId: parsed.data.simSubscriptionId ?? null,
        })
      : await createPersonalSimSession({
          actorUserId: authUser.id,
          leadId: parsed.data.leadId!,
          agentDeviceId: parsed.data.agentDeviceId,
          installationId: parsed.data.installationId,
          destination: parsed.data.destination,
        });
    return c.json({ ok: true, data: redactManagerCustomerView(authUser, data) });
  } catch (error) {
    if (error instanceof PersonalSimCallingError) {
      return c.json(
        { ok: false, error: { code: "PERSONAL_SIM", message: error.message } },
        error.status as 400,
      );
    }
    throw error;
  }
});

const evidenceSchema = z.object({
  sessionId: z.string().uuid(),
  callLogId: z.string().min(1),
  durationSeconds: z.number().int().nonnegative().max(14400),
  deviceObservedAt: z.string().datetime(),
  normalizedCallStart: z.string().datetime(),
  technicalFailure: z.boolean().default(false),
  direction: z.enum(["incoming", "outgoing"]).default("outgoing"),
});

callsRoute.post("/personal-sim/evidence", async (c) => {
  const authUser = c.get("authUser") as AuthUser;
  const parsed = evidenceSchema.safeParse(await c.req.json());
  if (!parsed.success) {
    return c.json({ ok: false, error: { code: "VALIDATION_ERROR", message: "Invalid body" } }, 400);
  }
  try {
    const origin = await callSessionOrigin(parsed.data.sessionId);
    if (parsed.data.direction === "incoming" && origin !== "data_centre") {
      return c.json(
        {
          ok: false,
          error: {
            code: "PERSONAL_SIM",
            message: "incoming evidence is only stored for a Data Centre call",
          },
        },
        400,
      );
    }
    const data =
      origin === "data_centre"
        ? await submitDataCentreEvidence({
            actorUserId: authUser.id,
            sessionId: parsed.data.sessionId,
            callLogId: parsed.data.callLogId,
            durationSeconds: parsed.data.durationSeconds,
            deviceObservedAt: new Date(parsed.data.deviceObservedAt),
            normalizedCallStart: new Date(parsed.data.normalizedCallStart),
            technicalFailure: parsed.data.technicalFailure,
            direction: parsed.data.direction,
          })
        : await submitPersonalSimEvidence({
            actorUserId: authUser.id,
            sessionId: parsed.data.sessionId,
            callLogId: parsed.data.callLogId,
            durationSeconds: parsed.data.durationSeconds,
            deviceObservedAt: new Date(parsed.data.deviceObservedAt),
            normalizedCallStart: new Date(parsed.data.normalizedCallStart),
            technicalFailure: parsed.data.technicalFailure,
          });
    return c.json({ ok: true, data });
  } catch (error) {
    if (error instanceof PersonalSimCallingError) {
      return c.json(
        { ok: false, error: { code: "PERSONAL_SIM", message: error.message } },
        error.status as 400,
      );
    }
    throw error;
  }
});
