import { createHash } from "node:crypto";
import postgres from "postgres";

/**
 * Stable signed int32 pair for pg_try_advisory_xact_lock(key1, key2).
 * Must stay identical for every API process so mixed fleets contend on one key.
 */
export function jobAdvisoryKeys(jobId: string): { key1: number; key2: number } {
  const digest = createHash("sha256").update(`propninja-job:${jobId}`).digest();
  return { key1: digest.readInt32BE(0), key2: digest.readInt32BE(4) };
}

function lockedFlag(value: unknown): boolean {
  return value === true || value === "t" || value === "true" || value === 1;
}

export type AdvisoryLockOutcome<T> = {
  acquired: boolean;
  result?: T;
  /** Set when the database could not be used. The critical section did not run. */
  error?: unknown;
};

/**
 * Hold a transaction-scoped advisory lock on a dedicated connection.
 *
 * The application pool cannot do this: postgres.js may run each statement on a
 * different session, so lock and unlock would not match, and a second checkout
 * of the same session would see the lock as re-entrant.
 *
 * The connection stays open until `fn` finishes. A second process calling this
 * for the same job id gets `acquired: false` immediately (`pg_try_*` does not wait).
 * Infrastructure failures skip the job. Errors thrown by `fn` propagate.
 */
export async function withDedicatedAdvisoryLock<T>(
  connectionString: string,
  jobId: string,
  fn: () => Promise<T>,
): Promise<AdvisoryLockOutcome<T>> {
  if (!connectionString.trim()) {
    return { acquired: false, error: new Error("DATABASE_URL is empty") };
  }

  const { key1, key2 } = jobAdvisoryKeys(jobId);
  const sql = postgres(connectionString, {
    max: 1,
    idle_timeout: 5,
    connect_timeout: 10,
  });

  let acquired = false;
  let result: T | undefined;
  let fnError: unknown;

  try {
    await sql.begin(async (tx) => {
      const rows = await tx.unsafe("SELECT pg_try_advisory_xact_lock($1::int, $2::int) AS locked", [
        key1,
        key2,
      ]);
      const locked = lockedFlag((rows[0] as { locked?: unknown } | undefined)?.locked);
      if (!locked) return;
      acquired = true;
      try {
        result = await fn();
      } catch (error) {
        fnError = error;
        throw error;
      }
    });
  } catch (error) {
    if (fnError) throw fnError;
    return { acquired: false, error };
  } finally {
    await sql.end({ timeout: 5 }).catch(() => undefined);
  }

  return acquired ? { acquired: true, result } : { acquired: false };
}
