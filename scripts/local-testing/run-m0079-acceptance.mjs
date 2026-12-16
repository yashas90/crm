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

function run(database) {
  const url = new URL(source.toString());
  url.pathname = `/${database}`;
  url.protocol = "postgresql:";
  const result = spawnSync(
    "pnpm",
    ["--filter", "@propninja/api", "exec", "tsx", "src/scripts/m0079-acceptance.ts"],
    {
      cwd: repoRoot,
      env: {
        ...process.env,
        DATABASE_URL: url.toString(),
        AUTH_JWT_SECRET: "m0079-acceptance-secret",
        NODE_ENV: "test",
        ALLOW_DEMO_AUTH: "false",
      },
      encoding: "utf8",
      shell: true,
    },
  );
  process.stdout.write(result.stdout ?? "");
  process.stderr.write((result.stderr ?? "").replace(/postgresql:\/\/\S+/gi, "[redacted]"));
  process.stdout.write(`exit ${database} ${result.status}\n`);
  return result.status ?? 1;
}

const forward = run("propninja_m0079_forward_test");
const rollback = run("propninja_m0079_rollback_test");
process.exit(forward === 0 && rollback === 0 ? 0 : 1);
