import { describe, expect, it } from "vitest";
import { withDedicatedAdvisoryLock } from "./advisoryLock.js";

/**
 * Runs only when PHASE1C_DATABASE_URL names a disposable loopback database.
 * Never reads the ambient DATABASE_URL, so a developer shell pointed at
 * `propninja` cannot satisfy this test.
 */
function disposableLockUrl(): string | null {
  const raw = process.env.PHASE1C_DATABASE_URL?.trim();
  if (!raw) return null;
  let parsed: URL;
  try {
    parsed = new URL(raw.replace(/^postgresql:/i, "postgres:"));
  } catch {
    return null;
  }
  const host = parsed.hostname.toLowerCase();
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  const loopback = host === "localhost" || host === "127.0.0.1" || host === "::1";
  const disposable =
    /(?:_test|_dev|_ci)$/i.test(database) && database.toLowerCase() !== "propninja";
  if (!loopback || !disposable) return null;
  return raw;
}

describe("withDedicatedAdvisoryLock (disposable database)", () => {
  it("lets a second session take a different job while the first is held", async ({ skip }) => {
    const url = disposableLockUrl();
    if (!url) {
      skip();
      return;
    }

    let releaseFirst!: () => void;
    const hold = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });

    const first = withDedicatedAdvisoryLock(url, "phase1c-lock-a", async () => {
      await hold;
      return "a";
    });
    await new Promise((resolve) => setTimeout(resolve, 300));
    const other = await withDedicatedAdvisoryLock(url, "phase1c-lock-b", async () => "b");
    expect(other).toEqual({ acquired: true, result: "b" });
    releaseFirst();
    await expect(first).resolves.toEqual({ acquired: true, result: "a" });
  });

  it("refuses a second session for the same job until the first commits", async ({ skip }) => {
    const url = disposableLockUrl();
    if (!url) {
      skip();
      return;
    }

    let releaseFirst!: () => void;
    const hold = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });

    const first = withDedicatedAdvisoryLock(url, "phase1c-lock-same", async () => {
      await hold;
      return "first";
    });
    await new Promise((resolve) => setTimeout(resolve, 300));
    const second = await withDedicatedAdvisoryLock(url, "phase1c-lock-same", async () => "second");
    expect(second.acquired).toBe(false);
    expect(second.result).toBeUndefined();
    releaseFirst();
    await expect(first).resolves.toEqual({ acquired: true, result: "first" });
  });
});
