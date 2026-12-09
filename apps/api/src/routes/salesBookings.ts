import { Hono } from "hono";
import { z } from "zod";
import { jsonError, jsonOk } from "../lib/response.js";
import { validate } from "../lib/validate.js";
import type { AuthUser } from "../middleware/auth.js";
import { writeRateLimit } from "../middleware/rateLimit.js";
import {
  createSalesBooking,
  getSalesBooking,
  listSalesBookings,
  progressSalesBooking,
  salesBookingReport,
} from "../services/salesBookingService.js";

export const salesBookingsRoutes = new Hono();

const scopeSchema = z.enum(["mine", "team", "all"]).optional();
const listSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  scope: scopeSchema,
  status: z.enum(["booked", "sold", "cancelled"]).optional(),
  projectId: z.string().uuid().optional(),
  ownerId: z.string().uuid().optional(),
  search: z.string().trim().max(120).optional(),
  dateFrom: z.string().date().optional(),
  dateTo: z.string().date().optional(),
});
const createSchema = z.object({
  leadId: z.string().uuid(),
  projectId: z.string().uuid(),
  unitId: z.string().uuid().nullable().optional(),
  unitReference: z.string().max(120).nullable().optional(),
  configuration: z.string().max(120).nullable().optional(),
  bookingDate: z.string().date(),
  saleValueRs: z.number().int().nonnegative(),
  bookingAmountRs: z.number().int().nonnegative().nullable().optional(),
  remarks: z.string().max(2000).nullable().optional(),
  submissionKey: z.string().min(1).max(128),
});
const progressSchema = z.object({
  status: z.enum(["sold", "cancelled"]),
  reason: z.string().max(2000).optional(),
  remarks: z.string().max(2000).nullable().optional(),
});
const reportSchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/),
  scope: scopeSchema,
});

function actor(user: AuthUser) {
  return { id: user.id, role: user.role };
}

salesBookingsRoutes.get("/", validate("query", listSchema), async (c) => {
  const authUser = c.get("authUser");
  if (!authUser) return jsonError(c, "UNAUTHORIZED", "Authentication required", 401);
  const data = await listSalesBookings(c.get("db"), actor(authUser), c.req.valid("query"));
  return jsonOk(c, data);
});

salesBookingsRoutes.get("/report", validate("query", reportSchema), async (c) => {
  const authUser = c.get("authUser");
  if (!authUser) return jsonError(c, "UNAUTHORIZED", "Authentication required", 401);
  const data = await salesBookingReport(c.get("db"), actor(authUser), c.req.valid("query"));
  return jsonOk(c, data);
});

salesBookingsRoutes.get("/:id", async (c) => {
  const authUser = c.get("authUser");
  if (!authUser) return jsonError(c, "UNAUTHORIZED", "Authentication required", 401);
  const data = await getSalesBooking(c.get("db"), actor(authUser), c.req.param("id"));
  return jsonOk(c, data);
});

salesBookingsRoutes.post("/", writeRateLimit, validate("json", createSchema), async (c) => {
  const authUser = c.get("authUser");
  if (!authUser) return jsonError(c, "UNAUTHORIZED", "Authentication required", 401);
  const data = await createSalesBooking(c.get("db"), actor(authUser), c.req.valid("json"));
  return jsonOk(c, data, undefined, 201);
});

salesBookingsRoutes.patch("/:id", writeRateLimit, validate("json", progressSchema), async (c) => {
  const authUser = c.get("authUser");
  if (!authUser) return jsonError(c, "UNAUTHORIZED", "Authentication required", 401);
  const data = await progressSalesBooking(
    c.get("db"),
    actor(authUser),
    c.req.param("id"),
    c.req.valid("json"),
  );
  return jsonOk(c, data);
});
