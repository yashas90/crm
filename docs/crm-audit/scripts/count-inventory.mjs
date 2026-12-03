import fs from "node:fs";
import path from "node:path";

function walk(dir, pred) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (["node_modules", "dist", ".next", "coverage", "android", "ios"].includes(ent.name)) {
        continue;
      }
      out.push(...walk(p, pred));
    } else if (pred(ent.name, p)) {
      out.push(p);
    }
  }
  return out;
}

const routeFiles = walk("apps/api/src/routes", (n) => n.endsWith(".ts") && !n.includes(".test."));
const methodRe = /\b[a-zA-Z_][\w]*\.(get|post|put|patch|delete)\(\s*[`'"]\//g;
let routeRegs = 0;
for (const f of routeFiles) {
  const text = fs.readFileSync(f, "utf8");
  routeRegs += (text.match(methodRe) || []).length;
}

const indexText = fs.readFileSync("apps/api/src/index.ts", "utf8");
const healthGets = (indexText.match(/\bapp\.get\(\s*[`'"]\//g) || []).length;
const mounts = (indexText.match(/\.route\(\s*[`'"]\//g) || []).length;

const testFiles = [
  ...walk("apps/api", (n) => /\.test\.(ts|tsx)$/.test(n)),
  ...walk("apps/web", (n) => /\.test\.(ts|tsx)$/.test(n)),
  ...walk("apps/mobile", (n) => /\.test\.(ts|tsx)$/.test(n)),
  ...walk("packages", (n) => /\.test\.(ts|tsx)$/.test(n)),
];
let itCount = 0;
let testCount = 0;
for (const f of testFiles) {
  const t = fs.readFileSync(f, "utf8");
  itCount += (t.match(/(^|\n)\s*it\(/g) || []).length;
  testCount += (t.match(/(^|\n)\s*test\(/g) || []).length;
}

const schema = fs.readFileSync("packages/db/src/schema/index.ts", "utf8");
const tables = (schema.match(/pgTable\(/g) || []).length;
const migrations = fs
  .readdirSync("packages/db/migrations")
  .filter((f) => f.endsWith(".sql")).length;
const perm = fs.readFileSync("packages/types/src/permissions.ts", "utf8");
const permStrings = (perm.match(/:\s*"[a-z0-9_]+:[a-z0-9_]+"/g) || []).length;
const webPages = walk("apps/web/src/app", (n) => n === "page.tsx").length;
const mobileScreens = walk(
  "apps/mobile/src/screens",
  (n) => n.endsWith("Screen.tsx") && !n.includes(".test."),
).length;
const jobFiles = walk(
  "apps/api/src/jobs",
  (n) => n.endsWith(".ts") && !n.includes(".test."),
).length;

console.log(
  JSON.stringify(
    {
      apps: 3,
      packages: 5,
      pgTables: tables,
      migrations,
      webPages,
      mobileScreens,
      apiRouteFiles: routeFiles.length,
      routeMethodRegistrationsApprox: routeRegs,
      indexAppGets: healthGets,
      indexRouteMounts: mounts,
      testFiles: testFiles.length,
      itBlocks: itCount,
      testBlocks: testCount,
      itPlusTest: itCount + testCount,
      permissionStrings: permStrings,
      jobSourceFiles: jobFiles,
    },
    null,
    2,
  ),
);
