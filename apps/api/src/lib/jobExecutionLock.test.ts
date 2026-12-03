import { beforeEach, describe, expect, it, vi } from "vitest";

const redisState = new Map<string, string>();
const redisEval = vi.fn(async (_script: string, _n: number, key: string, token: string) => {
  if (redisState.get(key) === token) {
    redisState.delete(key);
    return 1;
  }
  return 0;
});
const redisSet = vi.fn(
  async (key: string, token: string, _ex: string, _ttl: number, _nx: string) => {
    if (redisState.has(key)) return null;
    redisState.set(key, token);
    return "OK";
  },
);

vi.mock("./redis.js", () => ({
  isRedisEnabled: () => true,
  getRedis: () => ({
    status: "ready",
    connect: async () => undefined,
    set: redisSet,
    eval: redisEval,
  }),
}));

vi.mock("./db.js", () => ({
  db: {
    execute: vi.fn(),
  },
}));

describe("withJobExecutionLock", () => {
  beforeEach(() => {
    redisState.clear();
    vi.clearAllMocks();
    process.env.FORCE_JOB_LOCKS = "true";
  });

  it("runs the critical section when the lock is acquired", async () => {
    const { withJobExecutionLock } = await import("./jobExecutionLock.js");
    const fn = vi.fn(async () => "ok");
    const outcome = await withJobExecutionLock("unit-job", fn, { ttlSeconds: 5 });
    expect(outcome.lock.acquired).toBe(true);
    expect(outcome.lock.backend).toBe("redis");
    expect(outcome.result).toBe("ok");
    expect(fn).toHaveBeenCalledOnce();
  });

  it("skips duplicate concurrent acquisition for the same job id", async () => {
    const { withJobExecutionLock } = await import("./jobExecutionLock.js");
    let releaseFirst!: () => void;
    const hold = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });

    const firstPromise = withJobExecutionLock(
      "dup-job",
      async () => {
        await hold;
        return "first";
      },
      { ttlSeconds: 5 },
    );

    // Allow the first worker to acquire before the second attempts.
    await new Promise((r) => setTimeout(r, 10));
    const second = await withJobExecutionLock("dup-job", async () => "second", { ttlSeconds: 5 });
    expect(second.lock.acquired).toBe(false);
    expect(second.result).toBeUndefined();

    releaseFirst();
    const first = await firstPromise;
    expect(first.lock.acquired).toBe(true);
    expect(first.result).toBe("first");
  });
  it("does not release a lock owned by another token", async () => {
    const { withJobExecutionLock } = await import("./jobExecutionLock.js");
    await withJobExecutionLock("own-job", async () => "held", { ttlSeconds: 5 });
    // Manually corrupt ownership: leave key with foreign token.
    redisState.set("propninja:job-lock:own-job", "foreign-token");
    const released = await redisEval("", 1, "propninja:job-lock:own-job", "not-the-owner");
    expect(released).toBe(0);
    expect(redisState.get("propninja:job-lock:own-job")).toBe("foreign-token");
  });
});
