import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const psql = "C:\\Program Files\\PostgreSQL\\18\\bin\\psql.exe";
const adminPassword = fs
  .readFileSync("D:\\Development\\PostgreSQL\\CRM-Test\\secrets\\admin.pwd", "utf8")
  .trim();
const databases = ["propninja_m0079_forward_test", "propninja_m0079_rollback_test"];

function psqlAdmin(database, command) {
  const result = spawnSync(
    psql,
    [
      "-h",
      "127.0.0.1",
      "-p",
      "5434",
      "-U",
      "propninja_test_admin",
      "-d",
      database,
      "-v",
      "ON_ERROR_STOP=1",
      "-c",
      command,
    ],
    { env: { ...process.env, PGPASSWORD: adminPassword }, encoding: "utf8" },
  );
  if (result.status !== 0) {
    const detail = `${result.stderr ?? ""}\n${result.stdout ?? ""}`.replace(
      /postgresql:\/\/\S+/gi,
      "[redacted]",
    );
    throw new Error(detail || "psql failed");
  }
}

const envFile = fs.readFileSync(path.join(repoRoot, "apps/api/.env.phase3a.local"), "utf8");
const databaseLine = envFile.split(/\r?\n/).find((line) => line.startsWith("DATABASE_URL="));
if (!databaseLine) throw new Error("Isolated DATABASE_URL is missing");
const source = new URL(
  databaseLine.slice("DATABASE_URL=".length).replace(/^postgresql:/i, "postgres:"),
);
const sourceDb = decodeURIComponent(source.pathname.replace(/^\//, ""));
if (
  source.hostname !== "127.0.0.1" ||
  source.port !== "5434" ||
  source.username !== "propninja_test_runner" ||
  sourceDb !== "propninja_phase3a_test"
) {
  throw new Error("Refusing to clone credentials from a non-isolated database");
}

for (const name of databases) {
  if (!/^propninja_m0079_(forward|rollback)_test$/.test(name)) {
    throw new Error("Unexpected database name");
  }
  psqlAdmin(
    "postgres",
    `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${name}' AND pid <> pg_backend_pid()`,
  );
  psqlAdmin("postgres", `DROP DATABASE IF EXISTS ${name}`);
  psqlAdmin("postgres", `CREATE DATABASE ${name} OWNER propninja_test_runner`);
  psqlAdmin("postgres", `REVOKE ALL ON DATABASE ${name} FROM PUBLIC`);
  psqlAdmin("postgres", `GRANT CONNECT, TEMPORARY ON DATABASE ${name} TO propninja_test_runner`);
  psqlAdmin("postgres", `GRANT CONNECT, TEMPORARY ON DATABASE ${name} TO propninja_test_admin`);
  psqlAdmin(name, "GRANT USAGE, CREATE ON SCHEMA public TO propninja_test_runner");
  const url = new URL(source.toString());
  url.pathname = `/${name}`;
  url.protocol = "postgresql:";
  const migrated = spawnSync(
    "pnpm",
    ["--filter", "@propninja/db", "exec", "drizzle-kit", "migrate"],
    {
      cwd: repoRoot,
      env: { ...process.env, DATABASE_URL: url.toString() },
      encoding: "utf8",
      shell: true,
    },
  );
  if (migrated.status !== 0) {
    const detail = `${migrated.stderr ?? ""}\n${migrated.stdout ?? ""}`.replace(
      /postgresql:\/\/\S+/gi,
      "[redacted]",
    );
    throw new Error(detail || `migrate failed for ${name}`);
  }
  process.stdout.write(`migrated ${name}\n`);
}

process.stdout.write("disposable databases ready\n");
