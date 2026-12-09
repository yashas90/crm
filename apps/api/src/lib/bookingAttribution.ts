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

export function normalizeUnitReference(value: string | null | undefined) {
  const trimmed = value?.trim() ?? "";
  return trimmed.length === 0 ? null : trimmed;
}

export function validateSubmissionKey(submissionKey: string) {
  if (
    submissionKey !== submissionKey.trim() ||
    submissionKey.length < 1 ||
    submissionKey.length > 128
  ) {
    return { ok: false as const, code: "SUBMISSION_KEY" };
  }
  return { ok: true as const };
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
