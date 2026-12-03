import { randomUUID } from "node:crypto";
import { withDedicatedAdvisoryLock } from "@propninja/db";
import { env } from "./env.js";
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

async function holdPostgres<T>(
  jobId: string,
  fn: () => Promise<T>,
): Promise<{ acquired: boolean; result?: T }> {
  const outcome = await withDedicatedAdvisoryLock(env.DATABASE_URL, jobId, fn);
  if (!outcome.acquired && outcome.error) {
    logger.warn("Postgres advisory lock acquire failed", {
      jobId,
      error: outcome.error instanceof Error ? outcome.error.message : String(outcome.error),
    });
  }
  return { acquired: outcome.acquired, result: outcome.result };
}

/**
 * Run `fn` under one exclusive lock domain.
 *
 * Redis, when configured, is acquired first and released last. The critical
 * section also holds a dedicated Postgres transaction advisory lock. A process
 * that has no Redis still takes that same Postgres lock, so the two backends
 * cannot run the job at the same time.
 *
 * Failed acquisition skips the job. The section never runs unlocked.
 * Redis TTL expiry does not grant a second runner while the Postgres lock is held.
 * There is no lock renewal: a crashed process releases the Postgres lock when
 * its connection dies, and the Redis key expires on its own.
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
    const lock: JobLockResult = {
      acquired: false,
      released: false,
      backend: "redis",
    };
    try {
      const pg = await holdPostgres(jobId, fn);
      if (!pg.acquired) {
        lock.skippedReason = "postgres_lock_not_acquired";
        return { lock };
      }
      lock.acquired = true;
      return { result: pg.result, lock };
    } finally {
      lock.released = await releaseRedisLock(jobId, token);
    }
  }

  const pg = await holdPostgres(jobId, fn);
  if (!pg.acquired) {
    return {
      lock: {
        acquired: false,
        released: false,
        backend: "postgres",
        skippedReason: "lock_held_or_unavailable",
      },
    };
  }
  return {
    result: pg.result,
    lock: { acquired: true, released: true, backend: "postgres" },
  };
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
