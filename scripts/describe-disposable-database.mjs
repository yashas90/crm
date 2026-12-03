/**
 * Read-only inventory of a disposable local database.
 * Refuses `propninja` and any non-loopback or non-(*_test|*_dev|*_ci) target.
 * Prints counts only. Never prints the connection string.
 *
 *   node scripts/describe-disposable-database.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { classifyHost, parseDatabaseUrl } from "./assert-safe-database-target.lib.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function loadEnvFile(relPath) {
  const full = path.join(root, relPath);
  if (!fs.existsSync(full)) return;
  const text = fs.readFileSync(full, "utf8");
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

loadEnvFile("packages/db/.env");
loadEnvFile("apps/api/.env");

const requested = process.argv[2]?.trim();
if (requested) {
  if (!/(?:_test|_dev|_ci)$/i.test(requested) || requested.toLowerCase() === "propninja") {
    console.error(`[disposable-db] refusing requested database=${requested}`);
    process.exit(2);
  }
  const current = parseDatabaseUrl(process.env.DATABASE_URL ?? "");
  if (!current.ok) {
    console.error(`[disposable-db] ${current.reason}`);
    process.exit(1);
  }
  const rewritten = new URL(process.env.DATABASE_URL.replace(/^postgresql:/i, "postgres:"));
  rewritten.pathname = `/${requested}`;
  process.env.DATABASE_URL = rewritten.toString();
}

const parsed = parseDatabaseUrl(process.env.DATABASE_URL ?? "");
if (!parsed.ok) {
  console.error(`[disposable-db] ${parsed.reason}`);
  process.exit(1);
}

const hostClass = classifyHost(parsed.host);
const disposable = /(?:_test|_dev|_ci)$/i.test(parsed.database);
if (parsed.database.toLowerCase() === "propninja" || !disposable || hostClass !== "loopback") {
  console.error(
    `[disposable-db] refusing connection database=${parsed.database} host_class=${hostClass}`,
  );
  process.exit(2);
}

const sql = postgres(process.env.DATABASE_URL, { max: 1, connect_timeout: 10 });
try {
  const version = await sql`SHOW server_version`;
  const migrations = await sql`SELECT count(*)::int AS n FROM drizzle.__drizzle_migrations`;
  const tables =
    await sql`SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`;
  const indexes = await sql`SELECT count(*)::int AS n FROM pg_indexes WHERE schemaname = 'public'`;
  const foreignKeys =
    await sql`SELECT count(*)::int AS n FROM information_schema.table_constraints WHERE constraint_schema = 'public' AND constraint_type = 'FOREIGN KEY'`;
  const uniques =
    await sql`SELECT count(*)::int AS n FROM information_schema.table_constraints WHERE constraint_schema = 'public' AND constraint_type = 'UNIQUE'`;
  console.log(
    JSON.stringify({
      database: parsed.database,
      host_class: hostClass,
      port: parsed.port,
      server_version: version[0].server_version,
      migrations: migrations[0].n,
      tables: tables[0].n,
      indexes: indexes[0].n,
      foreign_keys: foreignKeys[0].n,
      unique_constraints: uniques[0].n,
    }),
  );
} finally {
  await sql.end({ timeout: 5 });
}
