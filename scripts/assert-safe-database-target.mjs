#!/usr/bin/env node
/**
 * Preflight for wipe/seed. Execution-boundary guards also run inside wipe/seed.
 *
 *   node scripts/assert-safe-database-target.mjs --mode=wipe|seed|check
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  assertDestructiveDatabaseAllowed,
  classifyHost,
  parseDatabaseUrl,
} from "./assert-safe-database-target.lib.mjs";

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
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

loadEnvFile("packages/db/.env");
loadEnvFile("apps/api/.env");

const modeArg = process.argv.find((a) => a.startsWith("--mode="));
const mode = modeArg ? modeArg.slice("--mode=".length) : "check";
const url = (process.env.DATABASE_URL ?? "").trim();

if (!url) {
  console.error("[db-safety] DATABASE_URL is not set — refusing to continue.");
  process.exit(1);
}

const parsed = parseDatabaseUrl(url);
if (!parsed.ok) {
  console.error(`[db-safety] ${parsed.reason}`);
  process.exit(1);
}

const hostClass = classifyHost(parsed.host);
console.log(
  `[db-safety] mode=${mode} host_class=${hostClass} host=${parsed.host} database=${parsed.database}`,
);

if (mode === "check") {
  if (hostClass !== "loopback" && hostClass !== "compose_local") {
    console.warn(
      "[db-safety] WARNING: DATABASE_URL host is not loopback/compose-local. Treat as potentially production-connected.",
    );
  }
  if (!process.env.ALLOW_DESTRUCTIVE_ON_DATABASE) {
    console.warn(
      "[db-safety] NOTE: ALLOW_DESTRUCTIVE_ON_DATABASE is unset — wipe/seed will refuse until set to the exact DB name.",
    );
  }
  process.exit(0);
}

if (mode !== "wipe" && mode !== "seed") {
  console.error(`[db-safety] Unknown mode: ${mode}`);
  process.exit(1);
}

const result = assertDestructiveDatabaseAllowed({
  mode,
  connectionString: url,
  env: process.env,
});

if (!result.ok) {
  console.error(`[db-safety] Refusing ${mode}: ${result.reason}`);
  process.exit(1);
}

console.log(`[db-safety] static policy OK for ${mode} on disposable database '${result.database}'`);
