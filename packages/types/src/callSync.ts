export type CallCountAvailability = "unavailable" | "unsynchronized" | "zero" | "counted";

/**
 * Separate a confirmed zero from a report that has not loaded or has never
 * received a successful handset sync. Call totals themselves are not recalculated here.
 */
export function callCountAvailability(input: {
  totalCalls: number;
  loaded: boolean;
  /**
   * ISO time of the last server-confirmed handset sync.
   * `undefined` means this figure is an aggregate that is not tied to one device.
   * `null` means this employee has no confirmed sync.
   */
  lastSuccessfulSyncAt?: string | null;
}): CallCountAvailability {
  if (!input.loaded || !Number.isFinite(input.totalCalls) || input.totalCalls < 0) {
    return "unavailable";
  }
  if (input.totalCalls > 0) return "counted";
  if (input.lastSuccessfulSyncAt === undefined) return "zero";
  if (!input.lastSuccessfulSyncAt) return "unsynchronized";
  return "zero";
}

export function callCountLabel(availability: CallCountAvailability, totalCalls: number): string {
  if (availability === "unavailable" || availability === "unsynchronized") return "—";
  return String(totalCalls);
}
