export type SalesBookingStatus = "booked" | "sold" | "cancelled";

export type BookingActor = {
  actorUserId: string;
  actorName: string;
  leadAssignedTo: string | null;
  leadOwnerName: string | null;
};

export type SalesOwnerSnapshot = {
  createdByUserId: string;
  createdByName: string;
  salesOwnerUserId: string;
  salesOwnerName: string;
};

export type SalesBookingRecord = {
  id: string;
  bookingDate: string;
  status: SalesBookingStatus;
  salesOwnerUserId: string;
  saleValueRs: number;
  submissionKey: string;
};

export function snapshotSalesOwner(
  input: BookingActor,
): { ok: true; snapshot: SalesOwnerSnapshot } | { ok: false; code: "LEAD_UNASSIGNED" } {
  const assigned = input.leadAssignedTo?.trim() || null;
  const ownerName = input.leadOwnerName?.trim() || null;
  if (!assigned || !ownerName) return { ok: false, code: "LEAD_UNASSIGNED" };
  return {
    ok: true,
    snapshot: {
      createdByUserId: input.actorUserId,
      createdByName: input.actorName.trim(),
      salesOwnerUserId: assigned,
      salesOwnerName: ownerName,
    },
  };
}

export function isConfirmedBooking(row: SalesBookingRecord) {
  return row.status === "booked" || row.status === "sold";
}

export function confirmedBookingsForOwner(
  rows: SalesBookingRecord[],
  ownerId: string,
  monthStart: string,
  monthEnd: string,
) {
  return rows.filter(
    (row) =>
      isConfirmedBooking(row) &&
      row.salesOwnerUserId === ownerId &&
      row.bookingDate >= monthStart &&
      row.bookingDate <= monthEnd,
  );
}

export function bookingPeriodTotals(
  rows: SalesBookingRecord[],
  monthStart: string,
  monthEnd: string,
) {
  const inMonth = rows.filter(
    (row) => row.bookingDate >= monthStart && row.bookingDate <= monthEnd,
  );
  const confirmed = inMonth.filter(isConfirmedBooking);
  return {
    confirmedBookings: confirmed.length,
    propertySaleValueRs: confirmed.reduce((total, row) => total + row.saleValueRs, 0),
    cancelledBookings: inMonth.filter((row) => row.status === "cancelled").length,
    recognizedRevenueRs: null,
  };
}

export function assertBookingCreator(actorUserId: string, createdByUserId: string) {
  if (actorUserId !== createdByUserId) return { ok: false as const, code: "ACTOR_MISMATCH" };
  return { ok: true as const };
}

export const MAX_SAFE_INR = Number.MAX_SAFE_INTEGER;

export const SALES_BOOKING_LOCK_ORDER = [
  "leads",
  "projects",
  "project_units",
  "sales_bookings",
  "users",
] as const;

const EDGE_SPACE = /^[\s\uFEFF]+|[\s\uFEFF]+$/g;

export function stripEdgeSpace(value: string) {
  return value.replace(EDGE_SPACE, "");
}

export function normalizeUnitReference(value: string | null | undefined) {
  const trimmed = stripEdgeSpace(value ?? "");
  return trimmed.length === 0 ? null : trimmed;
}

export function validateSubmissionKey(submissionKey: string) {
  if (
    submissionKey !== stripEdgeSpace(submissionKey) ||
    submissionKey.length < 1 ||
    submissionKey.length > 128
  ) {
    return { ok: false as const, code: "SUBMISSION_KEY" };
  }
  return { ok: true as const };
}

export function assertSafeInr(value: number) {
  if (!Number.isSafeInteger(value) || value < 0 || value > MAX_SAFE_INR) {
    return { ok: false as const, code: "AMOUNT" as const };
  }
  return { ok: true as const };
}

export type BookingSubmission = {
  leadId: string;
  projectId: string;
  unitId: string | null;
  unitReference: string | null;
  configuration: string | null;
  bookingDate: string;
  saleValueRs: number;
  bookingAmountRs: number | null;
};

export type StoredSalesBooking = BookingSubmission & {
  id: string;
  createdByUserId: string;
  salesOwnerUserId: string;
  salesOwnerName: string;
};

export function submissionPayloadMatches(existing: BookingSubmission, incoming: BookingSubmission) {
  return (
    existing.leadId === incoming.leadId &&
    existing.projectId === incoming.projectId &&
    existing.unitId === incoming.unitId &&
    existing.unitReference === incoming.unitReference &&
    existing.configuration === incoming.configuration &&
    existing.bookingDate === incoming.bookingDate &&
    existing.saleValueRs === incoming.saleValueRs &&
    existing.bookingAmountRs === incoming.bookingAmountRs
  );
}

export function canReadSalesBooking(
  actor: { userId: string; role: "admin" | "manager" | "agent"; teamUserIds?: string[] },
  booking: { createdByUserId: string; salesOwnerUserId: string },
) {
  if (actor.role === "admin") return true;
  if (actor.userId === booking.createdByUserId || actor.userId === booking.salesOwnerUserId) {
    return true;
  }
  return actor.role === "manager" && (actor.teamUserIds ?? []).includes(booking.salesOwnerUserId);
}

export function resolveSubmissionRetry(input: {
  actor: { userId: string; role: "admin" | "manager" | "agent"; teamUserIds?: string[] };
  existing: StoredSalesBooking;
  incoming: BookingSubmission;
}) {
  if (!submissionPayloadMatches(input.existing, input.incoming)) {
    return { code: "CONFLICT" as const };
  }
  if (!canReadSalesBooking(input.actor, input.existing)) return { code: "FORBIDDEN" as const };
  return { code: "REPLAY" as const, booking: input.existing };
}

export function unitBookingSubmissionKey(unitId: string, sequence: number) {
  return `unit:${unitId}:${sequence}`;
}

export function confirmedAchievementCount(salesBookingCount: number) {
  return salesBookingCount;
}

export function confirmedSalesBookingCount(rows: SalesBookingRecord[]) {
  return rows.filter(isConfirmedBooking).length;
}

export function rejectDuplicateSubmission(existingKeys: string[], submissionKey: string) {
  if (existingKeys.includes(submissionKey)) {
    return { ok: false as const, code: "DUPLICATE_BOOKING" };
  }
  return { ok: true as const };
}

export function planCancellation(input: {
  bookingDate: string;
  salesOwnerUserId: string;
  actorUserId: string;
  actorName: string;
  reason: string;
}) {
  const reason = input.reason.trim();
  if (!reason) return { ok: false as const, code: "CANCELLATION_REASON_REQUIRED" };
  return {
    ok: true as const,
    bookingDate: input.bookingDate,
    salesOwnerUserId: input.salesOwnerUserId,
    status: "cancelled" as const,
    cancelledByUserId: input.actorUserId,
    cancelledByName: input.actorName.trim(),
    cancellationReason: reason,
  };
}
