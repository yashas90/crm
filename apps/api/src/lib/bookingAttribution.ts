export type OwnerState = "snapshot" | "unavailable";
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
  salesOwnerUserId: string | null;
  salesOwnerName: string | null;
  ownerState: OwnerState;
};

export type SalesBookingRecord = {
  id: string;
  bookingDate: string;
  status: SalesBookingStatus;
  ownerState: OwnerState;
  salesOwnerUserId: string | null;
  saleValueRs: number;
  submissionKey: string;
};

export function snapshotSalesOwner(input: BookingActor): SalesOwnerSnapshot {
  const assigned = input.leadAssignedTo?.trim() || null;
  const ownerName = input.leadOwnerName?.trim() || null;
  const available = Boolean(assigned && ownerName);
  return {
    createdByUserId: input.actorUserId,
    createdByName: input.actorName,
    salesOwnerUserId: available ? assigned : null,
    salesOwnerName: available ? ownerName : null,
    ownerState: available ? "snapshot" : "unavailable",
  };
}

export function isConfirmedBooking(row: SalesBookingRecord) {
  return row.ownerState === "snapshot" && (row.status === "booked" || row.status === "sold");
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

export function rejectDuplicateSubmission(existingKeys: string[], submissionKey: string) {
  if (existingKeys.includes(submissionKey)) {
    return { ok: false as const, code: "DUPLICATE_BOOKING" };
  }
  return { ok: true as const };
}
