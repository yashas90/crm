import assert from "node:assert/strict";
import {
  assertDestructiveDatabaseAllowed,
  assertLiveDatabaseIdentity,
  classifyHost,
  parseDatabaseUrl,
  redactDatabaseUrl,
} from "./assert-safe-database-target.lib.mjs";

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`  ok - ${name}`);
}

console.log("assert-safe-database-target regression suite");

check("redacts credentials", () => {
  const redacted = redactDatabaseUrl("postgres://user:s3cret@localhost:5432/propninja_dev");
  assert.equal(redacted.includes("s3cret"), false);
  assert.equal(redacted.includes("user"), false);
  assert.match(redacted, /propninja_dev/);
});

check("rejects invalid URL", () => {
  const r = assertDestructiveDatabaseAllowed({
    mode: "wipe",
    connectionString: "not-a-url",
    env: {},
  });
  assert.equal(r.ok, false);
});

check("rejects missing database name", () => {
  const r = assertDestructiveDatabaseAllowed({
    mode: "seed",
    connectionString: "postgres://u:p@localhost:5432",
    env: { ALLOW_DESTRUCTIVE_ON_DATABASE: "propninja_dev" },
  });
  assert.equal(r.ok, false);
});

check("rejects NODE_ENV=production with all allow flags set", () => {
  const r = assertDestructiveDatabaseAllowed({
    mode: "wipe",
    connectionString: "postgres://u:p@localhost:5432/propninja_dev",
    env: {
      NODE_ENV: "production",
      CONFIRM_WIPE: "yes",
      CONFIRM_WIPE_DATABASE: "propninja_dev",
      ALLOW_DESTRUCTIVE_ON_DATABASE: "propninja_dev",
      ALLOW_REMOTE_DB_DESTRUCTIVE: "yes",
      ALLOW_PRODUCTION_DB_WIPE: "yes",
    },
  });
  assert.equal(r.ok, false);
  assert.match(r.reason, /NODE_ENV=production/);
});

check("rejects railway cloud host even with allow flags", () => {
  const r = assertDestructiveDatabaseAllowed({
    mode: "wipe",
    connectionString: "postgres://u:p@db.railway.app:5432/propninja_dev",
    env: {
      CONFIRM_WIPE: "yes",
      CONFIRM_WIPE_DATABASE: "propninja_dev",
      ALLOW_DESTRUCTIVE_ON_DATABASE: "propninja_dev",
      ALLOW_REMOTE_DB_DESTRUCTIVE: "yes",
    },
  });
  assert.equal(r.ok, false);
  assert.equal(r.hostClass, "blocked_cloud");
});

check("rejects staging host token", () => {
  const r = assertDestructiveDatabaseAllowed({
    mode: "seed",
    connectionString: "postgres://u:p@staging.internal:5432/propninja_test",
    env: { ALLOW_DESTRUCTIVE_ON_DATABASE: "propninja_test" },
  });
  assert.equal(r.ok, false);
});

check("rejects unknown remote host (no override)", () => {
  const r = assertDestructiveDatabaseAllowed({
    mode: "wipe",
    connectionString: "postgres://u:p@10.0.0.5:5432/propninja_dev",
    env: {
      CONFIRM_WIPE: "yes",
      CONFIRM_WIPE_DATABASE: "propninja_dev",
      ALLOW_DESTRUCTIVE_ON_DATABASE: "propninja_dev",
      ALLOW_REMOTE_DB_DESTRUCTIVE: "yes",
    },
  });
  assert.equal(r.ok, false);
});

check("rejects loopback with non-disposable database name (tunnel risk)", () => {
  const r = assertDestructiveDatabaseAllowed({
    mode: "wipe",
    connectionString: "postgres://u:p@127.0.0.1:5432/propninja",
    env: {
      CONFIRM_WIPE: "yes",
      CONFIRM_WIPE_DATABASE: "propninja",
      ALLOW_DESTRUCTIVE_ON_DATABASE: "propninja",
    },
  });
  assert.equal(r.ok, false);
  assert.match(r.reason, /disposable/);
});

check("rejects missing ALLOW_DESTRUCTIVE_ON_DATABASE", () => {
  const r = assertDestructiveDatabaseAllowed({
    mode: "seed",
    connectionString: "postgres://u:p@localhost:5432/propninja_dev",
    env: {},
  });
  assert.equal(r.ok, false);
});

check("rejects mismatched ALLOW_DESTRUCTIVE_ON_DATABASE", () => {
  const r = assertDestructiveDatabaseAllowed({
    mode: "seed",
    connectionString: "postgres://u:p@localhost:5432/propninja_dev",
    env: { ALLOW_DESTRUCTIVE_ON_DATABASE: "propninja_test" },
  });
  assert.equal(r.ok, false);
});

check("rejects wipe without CONFIRM_WIPE", () => {
  const r = assertDestructiveDatabaseAllowed({
    mode: "wipe",
    connectionString: "postgres://u:p@localhost:5432/propninja_dev",
    env: {
      ALLOW_DESTRUCTIVE_ON_DATABASE: "propninja_dev",
      CONFIRM_WIPE_DATABASE: "propninja_dev",
    },
  });
  assert.equal(r.ok, false);
});

check("rejects wipe with wrong CONFIRM_WIPE_DATABASE", () => {
  const r = assertDestructiveDatabaseAllowed({
    mode: "wipe",
    connectionString: "postgres://u:p@localhost:5432/propninja_dev",
    env: {
      ALLOW_DESTRUCTIVE_ON_DATABASE: "propninja_dev",
      CONFIRM_WIPE: "yes",
      CONFIRM_WIPE_DATABASE: "propninja_test",
    },
  });
  assert.equal(r.ok, false);
});

check("accepts disposable loopback wipe with full confirmations", () => {
  const r = assertDestructiveDatabaseAllowed({
    mode: "wipe",
    connectionString: "postgres://u:p@localhost:5432/propninja_dev",
    env: {
      ALLOW_DESTRUCTIVE_ON_DATABASE: "propninja_dev",
      CONFIRM_WIPE: "yes",
      CONFIRM_WIPE_DATABASE: "propninja_dev",
    },
  });
  assert.equal(r.ok, true);
  assert.equal(r.database, "propninja_dev");
});

check("accepts disposable test database seed", () => {
  const r = assertDestructiveDatabaseAllowed({
    mode: "seed",
    connectionString: "postgres://u:p@127.0.0.1:5432/propninja_test",
    env: { ALLOW_DESTRUCTIVE_ON_DATABASE: "propninja_test" },
  });
  assert.equal(r.ok, true);
});

check("accepts compose host with ci database", () => {
  const r = assertDestructiveDatabaseAllowed({
    mode: "seed",
    connectionString: "postgres://u:p@postgres:5432/propninja_ci",
    env: { ALLOW_DESTRUCTIVE_ON_DATABASE: "propninja_ci" },
  });
  assert.equal(r.ok, true);
  assert.equal(r.hostClass, "compose_local");
});

check("accepts suffix disposable names", () => {
  const r = assertDestructiveDatabaseAllowed({
    mode: "seed",
    connectionString: "postgres://u:p@localhost:5432/agents_dev",
    env: { ALLOW_DESTRUCTIVE_ON_DATABASE: "agents_dev" },
  });
  assert.equal(r.ok, true);
});

check("live identity mismatch fails", () => {
  const r = assertLiveDatabaseIdentity({
    expectedDatabase: "propninja_dev",
    liveDatabase: "propninja",
  });
  assert.equal(r.ok, false);
});

check("live identity match passes", () => {
  const r = assertLiveDatabaseIdentity({
    expectedDatabase: "propninja_ci",
    liveDatabase: "propninja_ci",
  });
  assert.equal(r.ok, true);
});

check("classifyHost marks production-like hosts", () => {
  assert.equal(classifyHost("db.railway.app"), "blocked_cloud");
  assert.equal(classifyHost("staging-db.internal"), "blocked_staging_or_prod_host");
  assert.equal(classifyHost("localhost"), "loopback");
});

check("parseDatabaseUrl extracts database", () => {
  const p = parseDatabaseUrl("postgresql://x:y@localhost:5432/propninja_dev");
  assert.equal(p.ok, true);
  assert.equal(p.database, "propninja_dev");
});

/** Proves policy failure never reaches a destructive executor. */
check("rejected targets never invoke destructive executor", () => {
  let destructiveCalls = 0;
  function runWipeIfAllowed(url, env) {
    const policy = assertDestructiveDatabaseAllowed({ mode: "wipe", connectionString: url, env });
    if (!policy.ok) return { executed: false, reason: policy.reason };
    // Simulated truncate — must not run when policy fails
    destructiveCalls += 1;
    return { executed: true };
  }

  const attempts = [
    [
      "postgres://u:p@db.railway.app:5432/propninja_dev",
      {
        CONFIRM_WIPE: "yes",
        CONFIRM_WIPE_DATABASE: "propninja_dev",
        ALLOW_DESTRUCTIVE_ON_DATABASE: "propninja_dev",
      },
    ],
    [
      "postgres://u:p@127.0.0.1:5432/propninja",
      {
        CONFIRM_WIPE: "yes",
        CONFIRM_WIPE_DATABASE: "propninja",
        ALLOW_DESTRUCTIVE_ON_DATABASE: "propninja",
      },
    ],
    [
      "postgres://u:p@localhost:5432/propninja_dev",
      {
        NODE_ENV: "production",
        CONFIRM_WIPE: "yes",
        CONFIRM_WIPE_DATABASE: "propninja_dev",
        ALLOW_DESTRUCTIVE_ON_DATABASE: "propninja_dev",
      },
    ],
  ];

  for (const [url, env] of attempts) {
    const result = runWipeIfAllowed(url, env);
    assert.equal(result.executed, false);
  }
  assert.equal(destructiveCalls, 0);

  const allowed = runWipeIfAllowed("postgres://u:p@localhost:5432/propninja_dev", {
    CONFIRM_WIPE: "yes",
    CONFIRM_WIPE_DATABASE: "propninja_dev",
    ALLOW_DESTRUCTIVE_ON_DATABASE: "propninja_dev",
  });
  assert.equal(allowed.executed, true);
  assert.equal(destructiveCalls, 1);
});

console.log(`\n${passed} tests passed`);
