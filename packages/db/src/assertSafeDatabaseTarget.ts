/**
 * Fail-closed guards for destructive DB utilities (wipe / destructive seed).
 * Keep behaviour aligned with scripts/assert-safe-database-target.lib.mjs (CLI/tests).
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
] as const;

const BLOCKED_HOST_TOKENS = ["prod", "production", "staging", "stage", "live"] as const;

const COMPOSE_HOSTS = new Set(["postgres", "db", "database", "pg"]);

const DEFAULT_DISPOSABLE_DATABASES = ["propninja_dev", "propninja_test", "propninja_ci"];

export type EnvMap = Record<string, string | undefined>;

export function redactDatabaseUrl(connectionString: string): string {
  const raw = String(connectionString ?? "");
  try {
    const normalized = raw.replace(/^postgresql:/i, "postgres:");
    const parsed = new URL(normalized);
    if (parsed.password) parsed.password = "***";
    if (parsed.username) parsed.username = "***";
    return parsed.toString().replace(/^postgres:/, "postgresql:");
  } catch {
    return "[unparseable-database-url]";
  }
}

export function parseDatabaseUrl(connectionString: string) {
  const raw = String(connectionString ?? "").trim();
  if (!raw) {
    return { ok: false as const, reason: "DATABASE_URL is not set", redacted: "" };
  }
  try {
    const normalized = raw.replace(/^postgresql:/i, "postgres:");
    const parsed = new URL(normalized);
    const host = (parsed.hostname || "").toLowerCase();
    const database = decodeURIComponent((parsed.pathname || "").replace(/^\//, "")).trim();
    if (!database) {
      return {
        ok: false as const,
        reason: "DATABASE_URL is missing a database name",
        host,
        database: "",
        redacted: redactDatabaseUrl(raw),
      };
    }
    return {
      ok: true as const,
      host,
      database,
      port: parsed.port || "5432",
      redacted: redactDatabaseUrl(raw),
    };
  } catch {
    return {
      ok: false as const,
      reason: "DATABASE_URL is not a valid postgres URL",
      redacted: "[unparseable-database-url]",
    };
  }
}

export function classifyHost(host: string): string {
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

export function getDisposableDatabaseNames(env: EnvMap = process.env): Set<string> {
  const fromEnv = (env.DISPOSABLE_DATABASE_NAMES || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const names = fromEnv.length > 0 ? fromEnv : DEFAULT_DISPOSABLE_DATABASES;
  return new Set(names.map((n) => n.toLowerCase()));
}

export function isDisposableDatabaseName(databaseName: string, env: EnvMap = process.env): boolean {
  const name = String(databaseName || "").toLowerCase();
  if (!name) return false;
  if (getDisposableDatabaseNames(env).has(name)) return true;
  return /_(dev|test|ci)$/.test(name);
}

export function assertDestructiveDatabaseAllowed(args: {
  mode: string;
  connectionString: string;
  env?: EnvMap;
}) {
  const { mode, connectionString, env = process.env } = args;

  if (mode !== "wipe" && mode !== "seed") {
    return { ok: false as const, reason: `Unknown destructive mode: ${mode}` };
  }

  if (env.NODE_ENV === "production") {
    return {
      ok: false as const,
      reason: "Destructive DB utilities are forbidden while NODE_ENV=production (no override)",
    };
  }

  const parsed = parseDatabaseUrl(connectionString);
  if (!parsed.ok) {
    return {
      ok: false as const,
      reason: parsed.reason,
      redacted: parsed.redacted,
    };
  }

  const hostClass = classifyHost(parsed.host);
  if (hostClass === "blocked_cloud" || hostClass === "blocked_staging_or_prod_host") {
    return {
      ok: false as const,
      reason: `Host class '${hostClass}' is never eligible for destructive utilities (no override)`,
      hostClass,
      host: parsed.host,
      database: parsed.database,
      redacted: parsed.redacted,
    };
  }
  if (hostClass === "remote_unknown") {
    return {
      ok: false as const,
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
      ok: false as const,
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
      ok: false as const,
      reason: "Set ALLOW_DESTRUCTIVE_ON_DATABASE to the exact disposable database name",
      hostClass,
      host: parsed.host,
      database: parsed.database,
      redacted: parsed.redacted,
    };
  }
  if (allowName !== parsed.database) {
    return {
      ok: false as const,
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
        ok: false as const,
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
        ok: false as const,
        reason: "Set CONFIRM_WIPE_DATABASE to the exact disposable database name",
        hostClass,
        host: parsed.host,
        database: parsed.database,
        redacted: parsed.redacted,
      };
    }
    if (confirmDb !== parsed.database) {
      return {
        ok: false as const,
        reason: "CONFIRM_WIPE_DATABASE must exactly match the DATABASE_URL database name",
        hostClass,
        host: parsed.host,
        database: parsed.database,
        redacted: parsed.redacted,
      };
    }
  }

  return {
    ok: true as const,
    hostClass,
    host: parsed.host,
    database: parsed.database,
    redacted: parsed.redacted,
    isLocal: hostClass === "loopback" || hostClass === "compose_local",
    isRemote: false,
  };
}

export function assertLiveDatabaseIdentity(args: {
  expectedDatabase: string;
  liveDatabase: string;
}) {
  const expected = String(args.expectedDatabase || "");
  const live = String(args.liveDatabase || "");
  if (!expected || !live) {
    return { ok: false as const, reason: "Missing expected or live database identity" };
  }
  if (expected !== live) {
    return {
      ok: false as const,
      reason: "Live database identity mismatch (URL vs current_database)",
      expectedDatabase: expected,
      liveDatabase: live,
    };
  }
  return { ok: true as const, database: live };
}
