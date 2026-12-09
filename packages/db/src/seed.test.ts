import path from "node:path";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { beforeAll, describe, expect, it } from "vitest";
import { assertDestructiveDatabaseAllowed } from "./assertSafeDatabaseTarget.js";
import { seedDemoData } from "./seed.js";

const migrationsFolder = path.join(path.dirname(fileURLToPath(import.meta.url)), "../migrations");

describe("seedDemoData", () => {
  beforeAll(async () => {
    if (!process.env.DATABASE_URL) return;

    const client = postgres(process.env.DATABASE_URL, { max: 1 });
    const db = drizzle(client);
    await migrate(db, { migrationsFolder });
    await client.end();
  });

  it("rejects a database name that is not disposable", () => {
    const result = assertDestructiveDatabaseAllowed({
      mode: "seed",
      connectionString: "postgresql://propninja_test_runner@127.0.0.1:5434/propninja",
      env: { ALLOW_DESTRUCTIVE_ON_DATABASE: "propninja", NODE_ENV: "test" },
    });
    expect(result.ok).toBe(false);
  });

  it("runs without throwing when DATABASE_URL is reachable", async ({ skip }) => {
    if (!process.env.DATABASE_URL) {
      skip();
    }

    await expect(seedDemoData()).resolves.toMatchObject({
      orgId: expect.any(String),
      leadCount: expect.any(Number),
    });
  });
});
