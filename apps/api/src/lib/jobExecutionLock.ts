import { createHash, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { sqlRows } from "./contactPool/sql.js";
import { db } from "./db.js";
import { logger } from "./logger.js";
import { getRedis, isRedisEnabled } from "./redis.js";

export type JobLockResult = {
  acquired: boolean;
  released: boolean;
  backend: "redis" | "postgres" | "none";
  skippedReason?: string;
};

function lockKey(jobId: string): string {
  return `propninja:job-lock:${jobId}`;
}

/** Stable signed int32 for pg_try_advisory_lock(key1, key2). */
function advisoryPair(jobId: string): { key1: number; key2: number } {
  const digest = createHash("sha256").update(`propninja-job:${jobId}`).digest();
  const key1 = digest.readInt32BE(0);
  const key2 = digest.readInt32BE(4);
  return { key1, key2 };
}

async function tryRedisLock(
  jobId: string,
  ttlSeconds: number,
): Promise<{
  acquired: boolean;
  token: string | null;
}> {
  const redis = getRedis();
  if (!redis) return { acquired: false, token: null };
  const token = randomUUID();
  try {
    if (redis.status !== "ready") {
      await redis.connect().catch(() => undefined);
    }
    const result = await redis.set(lockKey(jobId), token, "EX", ttlSeconds, "NX");
    return { acquired: result === "OK", token: result === "OK" ? token : null };
  } catch (error) {
    logger.warn("Redis job lock acquire failed", {
      jobId,
      error: error instanceof Error ? error.message : String(error),
    });
    return { acquired: false, token: null };
  }
}

async function releaseRedisLock(jobId: string, token: string): Promise<boolean> {
  const redis = getRedis();
  if (!redis) return false;
  const script = `
    if redis.call("get", KEYS[1]) == ARGV[1] then
      return redis.call("del", KEYS[1])
    else
      return 0
    end
  `;
  try {
    const result = await redis.eval(script, 1, lockKey(jobId), token);
    return result === 1;
  } catch (error) {
    logger.warn("Redis job lock release failed", {
      jobId,
      error: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
}

async function tryPgLock(jobId: string): Promise<boolean> {
  const { key1, key2 } = advisoryPair(jobId);
  try {
    const rows = sqlRows(
      await db.execute(sql`SELECT pg_try_advisory_lock(${key1}, ${key2}) AS locked`),
    );
    return Boolean(rows[0]?.locked);
  } catch (error) {
    logger.warn("Postgres advisory lock acquire failed", {
      jobId,
      error: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
}

async function releasePgLock(jobId: string): Promise<boolean> {
  const { key1, key2 } = advisoryPair(jobId);
  try {
    const rows = sqlRows(
      await db.execute(sql`SELECT pg_advisory_unlock(${key1}, ${key2}) AS unlocked`),
    );
    return Boolean(rows[0]?.unlocked);
  } catch (error) {
    logger.warn("Postgres advisory lock release failed", {
      jobId,
      error: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
}

/**
 * Run `fn` under a short-lived exclusive lock.
 * Prefers Redis (ownership-verified release). Falls back to PostgreSQL session
 * advisory locks when Redis is unavailable — never silently runs unlocked when
 * a lock backend exists but acquisition fails (returns skipped).
 */
export async function withJobExecutionLock<T>(
  jobId: string,
  fn: () => Promise<T>,
  options?: { ttlSeconds?: number },
): Promise<{ result?: T; lock: JobLockResult }> {
  const ttlSeconds = options?.ttlSeconds ?? 14 * 60;

  if (isRedisEnabled()) {
    const { acquired, token } = await tryRedisLock(jobId, ttlSeconds);
    if (!acquired || !token) {
      return {
        lock: {
          acquired: false,
          released: false,
          backend: "redis",
          skippedReason: "lock_held_or_unavailable",
        },
      };
    }
    try {
      const result = await fn();
      const released = await releaseRedisLock(jobId, token);
      return { result, lock: { acquired: true, released, backend: "redis" } };
    } catch (error) {
      await releaseRedisLock(jobId, token);
      throw error;
    }
  }

  const acquired = await tryPgLock(jobId);
  if (!acquired) {
    return {
      lock: {
        acquired: false,
        released: false,
        backend: "postgres",
        skippedReason: "lock_held_or_unavailable",
      },
    };
  }
  try {
    const result = await fn();
    const released = await releasePgLock(jobId);
    return { result, lock: { acquired: true, released, backend: "postgres" } };
  } catch (error) {
    await releasePgLock(jobId);
    throw error;
  }
}

/** Acquire exclusive lock or skip — at-least-once safe when business ops are idempotent. */
export async function runExclusiveJob<T>(
  jobId: string,
  fn: () => Promise<T>,
  options?: { ttlSeconds?: number },
): Promise<T | undefined> {
  // Vitest unit suites call sync* helpers directly without Redis/DB lock infra.
  if (process.env.VITEST === "true" && process.env.FORCE_JOB_LOCKS !== "true") {
    return fn();
  }
  const { result, lock } = await withJobExecutionLock(jobId, fn, options);
  if (!lock.acquired) {
    logger.info("Skipped job; exclusive lock not acquired", {
      jobId,
      backend: lock.backend,
      reason: lock.skippedReason,
    });
    return undefined;
  }
  return result;
}
