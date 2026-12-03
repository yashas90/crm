/**
 * Fail-closed guards for destructive DB utilities (wipe / destructive seed).
 * Never logs credentials. Flags cannot authorize production/staging/cloud targets.
 */

const CLOUD_HOST_SUFFIXES = [
  ".railway.app",
  ".neon.tech",
  ".supabase.co",
  ".amazonaws.com",
  ".azure.com",
  ".render.com",
  ".timescaledb.io",
];

const BLOCKED_HOST_TOKENS = ["prod", "production", "staging", "stage", "live"];

/** Compose service hostnames still require a disposable database name. */
const COMPOSE_HOSTS = new Set(["postgres", "db", "database", "pg"]);

const DEFAULT_DISPOSABLE_DATABASES = ["propninja_dev", "propninja_test", "propninja_ci"];

export function redactDatabaseUrl(connectionString) {
  const raw = String(connectionString ?? "");
  try {
    const normalized = raw.replace(/^postgresql:/i, "postgres:");
    const parsed = new URL(normalized);
    if (parsed.password) parsed.password = "***";
    if (parsed.username) parsed.username = parsed.username ? "***" : "";
    return parsed.toString().replace(/^postgres:/, "postgresql:");
  } catch {
    return "[unparseable-database-url]";
  }
}

export function parseDatabaseUrl(connectionString) {
  const raw = String(connectionString ?? "").trim();
  if (!raw) {
    return { ok: false, reason: "DATABASE_URL is not set", redacted: "" };
  }
  try {
    const normalized = raw.replace(/^postgresql:/i, "postgres:");
    const parsed = new URL(normalized);
    const host = (parsed.hostname || "").toLowerCase();
    const database = decodeURIComponent((parsed.pathname || "").replace(/^\//, "")).trim();
    if (!database) {
      return {
        ok: false,
        reason: "DATABASE_URL is missing a database name",
        host,
        database: "",
        redacted: redactDatabaseUrl(raw),
      };
    }
    return {
      ok: true,
      host,
      database,
      port: parsed.port || "5432",
      redacted: redactDatabaseUrl(raw),
    };
  } catch {
    return {
      ok: false,
      reason: "DATABASE_URL is not a valid postgres URL",
      redacted: "[unparseable-database-url]",
    };
  }
}

export function classifyHost(host) {
  const h = (host || "").toLowerCase();
  if (!h || h === "localhost" || h === "127.0.0.1" || h === "::1") {
    return "loopback";
  }
  if (CLOUD_HOST_SUFFIXES.some((suffix) => h.endsWith(suffix))) {
    return "blocked_cloud";
  }
  if (BLOCKED_HOST_TOKENS.some((token) => h.includes(token))) {
    return "blocked_staging_or_prod_host";
  }
  if (COMPOSE_HOSTS.has(h)) {
    return "compose_local";
  }
  return "remote_unknown";
}

/** @deprecated use classifyHost + parseDatabaseUrl */
export function classifyDatabaseUrl(connectionString) {
  const parsed = parseDatabaseUrl(connectionString);
  if (!parsed.ok) return { class: "unparseable", host: parsed.host || "" };
  return { class: classifyHost(parsed.host), host: parsed.host };
}

export function getDisposableDatabaseNames(env = process.env) {
  const fromEnv = (env.DISPOSABLE_DATABASE_NAMES || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const names = fromEnv.length > 0 ? fromEnv : DEFAULT_DISPOSABLE_DATABASES;
  return new Set(names.map((n) => n.toLowerCase()));
}

export function isDisposableDatabaseName(databaseName, env = process.env) {
  const name = String(databaseName || "").toLowerCase();
  if (!name) return false;
  if (getDisposableDatabaseNames(env).has(name)) return true;
  return /_(dev|test|ci)$/.test(name);
}

/**
 * Static policy check (no network). Live identity must still be verified.
 * Authorization flags never override production / cloud / staging rejection.
 */
export function assertDestructiveDatabaseAllowed({ mode, connectionString, env = process.env }) {
  if (mode !== "wipe" && mode !== "seed") {
    return { ok: false, reason: `Unknown destructive mode: ${mode}` };
  }

  if (env.NODE_ENV === "production") {
    return {
      ok: false,
      reason: "Destructive DB utilities are forbidden while NODE_ENV=production (no override)",
    };
  }

  const parsed = parseDatabaseUrl(connectionString);
  if (!parsed.ok) {
    return {
      ok: false,
      reason: parsed.reason,
      redacted: parsed.redacted,
    };
  }

  const hostClass = classifyHost(parsed.host);
  if (hostClass === "blocked_cloud" || hostClass === "blocked_staging_or_prod_host") {
    return {
      ok: false,
      reason: `Host class '${hostClass}' is never eligible for destructive utilities (no override)`,
      hostClass,
      host: parsed.host,
      database: parsed.database,
      redacted: parsed.redacted,
    };
  }
  if (hostClass === "remote_unknown") {
    return {
      ok: false,
      reason:
        "Remote/non-loopback hosts are never eligible for wipe/seed (SSH tunnels to unknown hosts included)",
      hostClass,
      host: parsed.host,
      database: parsed.database,
      redacted: parsed.redacted,
    };
  }

  if (!isDisposableDatabaseName(parsed.database, env)) {
    return {
      ok: false,
      reason: `Database '${parsed.database}' is not a designated disposable name (use *_dev/*_test/*_ci or DISPOSABLE_DATABASE_NAMES)`,
      hostClass,
      host: parsed.host,
      database: parsed.database,
      redacted: parsed.redacted,
    };
  }

  const allowName = (env.ALLOW_DESTRUCTIVE_ON_DATABASE || "").trim();
  if (!allowName) {
    return {
      ok: false,
      reason: "Set ALLOW_DESTRUCTIVE_ON_DATABASE to the exact disposable database name",
      hostClass,
      host: parsed.host,
      database: parsed.database,
      redacted: parsed.redacted,
    };
  }
  if (allowName !== parsed.database) {
    return {
      ok: false,
      reason: "ALLOW_DESTRUCTIVE_ON_DATABASE must exactly match the DATABASE_URL database name",
      hostClass,
      host: parsed.host,
      database: parsed.database,
      redacted: parsed.redacted,
    };
  }

  if (mode === "wipe") {
    if (env.CONFIRM_WIPE !== "yes") {
      return {
        ok: false,
        reason: "Set CONFIRM_WIPE=yes",
        hostClass,
        host: parsed.host,
        database: parsed.database,
        redacted: parsed.redacted,
      };
    }
    const confirmDb = (env.CONFIRM_WIPE_DATABASE || "").trim();
    if (!confirmDb) {
      return {
        ok: false,
        reason: "Set CONFIRM_WIPE_DATABASE to the exact disposable database name",
        hostClass,
        host: parsed.host,
        database: parsed.database,
        redacted: parsed.redacted,
      };
    }
    if (confirmDb !== parsed.database) {
      return {
        ok: false,
        reason: "CONFIRM_WIPE_DATABASE must exactly match the DATABASE_URL database name",
        hostClass,
        host: parsed.host,
        database: parsed.database,
        redacted: parsed.redacted,
      };
    }
  }

  return {
    ok: true,
    hostClass,
    host: parsed.host,
    database: parsed.database,
    redacted: parsed.redacted,
    isLocal: hostClass === "loopback" || hostClass === "compose_local",
    isRemote: false,
  };
}

/**
 * Compare URL database name to a live `current_database()` result.
 * Callers must use the same connection for subsequent destructive SQL.
 */
export function assertLiveDatabaseIdentity({ expectedDatabase, liveDatabase }) {
  const expected = String(expectedDatabase || "");
  const live = String(liveDatabase || "");
  if (!expected || !live) {
    return { ok: false, reason: "Missing expected or live database identity" };
  }
  if (expected !== live) {
    return {
      ok: false,
      reason: "Live database identity mismatch (URL vs current_database)",
      expectedDatabase: expected,
      liveDatabase: live,
    };
  }
  return { ok: true, database: live };
}
