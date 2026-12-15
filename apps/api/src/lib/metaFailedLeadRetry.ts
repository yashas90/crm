/**
 * Which stored Meta leadgen deliveries still need a Graph re-pull.
 * A failed ingest used to wait for the next form scan, and that scan can
 * miss the lead once it falls outside the page cap or the time window.
 */

export const META_FAILED_LEAD_MAX_ATTEMPTS = 200;
/** Fast retries (every 30s). After this, only the deeper pull keeps going. */
export const META_FAILED_LEAD_FAST_ATTEMPTS = 40;
export const META_FAILED_LEAD_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;
/** Queued/processing rows younger than this may still be in the webhook worker. */
export const META_STUCK_LEAD_MS = 3 * 60 * 1000;

const STUCK_STATUSES = new Set(["queued", "processing", "received"]);

export type FailedLeadRetryRow = {
  status: string;
  retryCount: number;
  createdAt: Date;
  errorMessage?: string | null;
};

/**
 * Space Graph re-pulls after a failure. The first retry can run on the next
 * 30s tick. Later attempts wait longer so a database rejection cannot call
 * the leadgen API once per tick.
 */
export function metaFailedLeadRetryDelayMs(retryCount: number): number {
  if (retryCount <= 0) return 30_000;
  const step = Math.min(retryCount, 5);
  return Math.min(60_000 * 2 ** (step - 1), 15 * 60 * 1000);
}

export function isMetaLeadRetryDue(
  row: FailedLeadRetryRow,
  now = Date.now(),
  thorough = false,
): boolean {
  const age = now - row.createdAt.getTime();
  if (age < 0 || age > META_FAILED_LEAD_MAX_AGE_MS) return false;
  if ((row.errorMessage ?? "").startsWith("permanent ")) return false;
  if (row.retryCount >= META_FAILED_LEAD_MAX_ATTEMPTS) return false;

  if (row.status === "failed") {
    return thorough || row.retryCount < META_FAILED_LEAD_FAST_ATTEMPTS;
  }

  if (STUCK_STATUSES.has(row.status)) {
    return age >= META_STUCK_LEAD_MS;
  }

  return false;
}
