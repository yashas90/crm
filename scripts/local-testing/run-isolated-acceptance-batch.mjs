import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const envFile = fs.readFileSync(path.join(repoRoot, "apps/api/.env.phase3a.local"), "utf8");
const databaseLine = envFile.split(/\r?\n/).find((line) => line.startsWith("DATABASE_URL="));
if (!databaseLine) throw new Error("Isolated DATABASE_URL is missing");
const source = new URL(
  databaseLine.slice("DATABASE_URL=".length).replace(/^postgresql:/i, "postgres:"),
);
if (
  source.hostname !== "127.0.0.1" ||
  source.port !== "5434" ||
  source.username !== "propninja_test_runner"
) {
  throw new Error("Refusing database target");
}

const tests = [
  "src/services/inboundLeadAssignment.test.ts",
  "src/lib/leadAssignmentPolicy.test.ts",
  "src/routes/assignmentRules.policy.test.ts",
  "src/services/metaFormAssignment.test.ts",
  "src/lib/metaInboundEnquiry.test.ts",
  "src/lib/employeeEscalationGate.test.ts",
  "src/lib/combinedCallStats.test.ts",
  "src/services/metaInboundConversion.pg.test.ts",
];

const env = Object.fromEntries(
  Object.entries({
    ...process.env,
    DATABASE_URL: source.toString(),
    AUTH_JWT_SECRET: "isolated-acceptance-secret-min16",
    NODE_ENV: "test",
    ALLOW_DEMO_AUTH: "false",
  }).filter(([key]) => key !== "REDIS_URL"),
);

const result = spawnSync(
  "pnpm",
  ["--filter", "@propninja/api", "exec", "vitest", "run", ...tests],
  {
    cwd: repoRoot,
    env,
    encoding: "utf8",
    shell: true,
  },
);
process.stdout.write((result.stdout ?? "").replace(/postgresql:\/\/\S+/gi, "[redacted]"));
process.stderr.write((result.stderr ?? "").replace(/postgresql:\/\/\S+/gi, "[redacted]"));
process.exit(result.status ?? 1);
