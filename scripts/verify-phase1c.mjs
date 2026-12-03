#!/usr/bin/env node
/**
 * Documented Phase 1C verification sequence (safe / non-deploying).
 *
 * Pure local checks (no disposable DB required):
 *   node scripts/verify-phase1c.mjs --mode=unit
 *
 * Disposable DB checks (requires DATABASE_URL -> *_test/*_dev/*_ci + ALLOW_DESTRUCTIVE_ON_DATABASE):
 *   node scripts/verify-phase1c.mjs --mode=integration
 *
 * Full documented sequence prints commands only unless --execute is passed.
 */
import { spawnSync } from "node:child_process";

const mode = (process.argv.find((a) => a.startsWith("--mode=")) ?? "--mode=help").slice(7);
const execute = process.argv.includes("--execute");

const UNIT = [
  ["pnpm", ["db:safety-test"]],
  ["pnpm", ["--filter", "@propninja/types", "test"]],
  ["pnpm", ["--filter", "@propninja/ui", "test"]],
  ["pnpm", ["lint"]],
  [
    "pnpm",
    [
      "--filter",
      "@propninja/api",
      "test",
      "--",
      "src/lib/schedulerMode.test.ts",
      "src/lib/jobExecutionLock.test.ts",
      "src/routes/locationRoutes.test.ts",
      "src/routes/contactPoolAuthz.test.ts",
    ],
  ],
  ["pnpm", ["--filter", "@propninja/api", "exec", "tsc", "--noEmit"]],
  ["pnpm", ["--filter", "@propninja/web", "exec", "tsc", "--noEmit"]],
  ["pnpm", ["--filter", "@propninja/mobile", "exec", "tsc", "--noEmit"]],
];

const INTEGRATION = [
  ["pnpm", ["db:safety-check"]],
  ["pnpm", ["db:migrate"]],
  ["pnpm", ["db:seed"]],
  ["pnpm", ["test"]],
];

function run(cmd, args) {
  console.log(`\n> ${cmd} ${args.join(" ")}`);
  if (!execute) return 0;
  const result = spawnSync(cmd, args, { stdio: "inherit", shell: true });
  return result.status ?? 1;
}

if (mode === "help" || mode === "") {
  console.log(`Phase 1C verification helper

Usage:
  node scripts/verify-phase1c.mjs --mode=unit [--execute]
  node scripts/verify-phase1c.mjs --mode=integration [--execute]

Prerequisites for integration:
  - DATABASE_URL points at disposable DB (*_test / *_dev / *_ci) on loopback
  - ALLOW_DESTRUCTIVE_ON_DATABASE equals that DB name
  - No production credentials / SCHEDULER_MODE=disabled recommended for API smoke
`);
  process.exit(0);
}

const steps = mode === "integration" ? [...UNIT, ...INTEGRATION] : UNIT;
let failed = 0;
for (const [cmd, args] of steps) {
  const code = run(cmd, args);
  if (code !== 0) failed = code;
}
if (!execute) {
  console.log("\nDry-run only. Re-run with --execute to run commands.");
}
process.exit(failed);
