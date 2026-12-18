/**
 * Flags mobile patterns that move the screen or blank it.
 * A real user action or process restore may opt out with the comment on the previous line:
 *   stability-allow-scroll: <reason>
 *   stability-allow-app-state: <reason>
 *   stability-allow-null: <reason>
 *   stability-allow-invalidate: <reason>
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "src");
const scrollCall =
  /scrollToOffset|scrollToIndex|scrollToEnd|maintainVisibleContentPosition|initialScrollIndex|\.scrollTo\s*\(/;
const unstableKey = /key=\{(?:Date\.now|Math\.random|refresh)/;
const reloadCall = /Updates\.reload|reloadAsync\s*\(/;
const appStateCall = /AppState\.addEventListener/;
const returnNull = /return null;/;
const backgroundSpinner = /refreshing=\{[^}\n]*\bis(?:Refetching|Fetching)\b/;
const indefiniteRefreshing = /is(?:Refetching|Fetching)\s*\?\s*["']Refreshing/;
const zeroFocusInterval = /minIntervalMs:\s*0\b/;
const invalidateAll = /invalidateQueries\(\s*(?:\{\s*refetchType:\s*["']active["']\s*\}|\s*)\s*\)/;
const indefinitePending = /isPending\s*\|\|\s*isLoading/;

const failures = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__" || entry.name === "test") continue;
      walk(full);
      continue;
    }
    if (!entry.name.endsWith(".ts") && !entry.name.endsWith(".tsx")) continue;
    const text = fs.readFileSync(full, "utf8");
    const lines = text.split(/\r?\n/);
    const relative = path.relative(root, full).replaceAll("\\", "/");
    let appStateCount = 0;
    let appStateAllowed = 0;
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      const trimmed = line.trim();
      if (trimmed.startsWith("//") || trimmed.startsWith("*") || trimmed.startsWith("/*")) continue;
      const previous = lines.slice(Math.max(0, index - 2), index).join(" ");
      if (scrollCall.test(line) && !previous.includes("stability-allow-scroll:")) {
        failures.push(`${relative}:${index + 1} unauthorized programmatic scroll`);
      }
      if (unstableKey.test(line)) {
        failures.push(`${relative}:${index + 1} unstable screen or list key`);
      }
      if (reloadCall.test(line) && !previous.includes("stability-allow-reload:")) {
        failures.push(`${relative}:${index + 1} unapproved app reload`);
      }
      if (appStateCall.test(line)) {
        appStateCount += 1;
        if (previous.includes("stability-allow-app-state:")) appStateAllowed += 1;
      }
      if (
        entry.name.endsWith("Screen.tsx") &&
        returnNull.test(line) &&
        !previous.includes("stability-allow-null:")
      ) {
        failures.push(`${relative}:${index + 1} screen returns null`);
      }
      if (backgroundSpinner.test(line)) {
        failures.push(`${relative}:${index + 1} background fetching is bound to RefreshControl`);
      }
      if (indefiniteRefreshing.test(line)) {
        failures.push(`${relative}:${index + 1} Refreshing label follows background fetching`);
      }
      if (zeroFocusInterval.test(line)) {
        failures.push(`${relative}:${index + 1} focus refresh has no interval`);
      }
      if (entry.name.endsWith("Screen.tsx") && indefinitePending.test(line)) {
        failures.push(`${relative}:${index + 1} pending state is used as indefinite loading`);
      }
      if (invalidateAll.test(line) && !previous.includes("stability-allow-invalidate:")) {
        failures.push(`${relative}:${index + 1} invalidates every active query`);
      }
    }
    if (appStateCount > 1 && appStateAllowed !== appStateCount) {
      failures.push(`${relative} registers AppState ${appStateCount} times`);
    }
  }
}

const rulePath = path.resolve(
  root,
  "..",
  "..",
  "..",
  ".cursor",
  "rules",
  "11-mobile-rendering-stability.mdc",
);
const ruleText = fs.readFileSync(rulePath, "utf8");
for (const phrase of [
  "Jest PASS is not native acceptance",
  "A Jest or missing-scrollTo check is not native acceptance",
  "Refresh and banners must not change scroll offset",
  "Content size must not oscillate",
  "A built APK is not functional acceptance",
  "An emulator on the login screen is not authenticated acceptance",
  "Do not mark unexecuted tests passed",
]) {
  if (!ruleText.includes(phrase)) {
    failures.push(`stability rule is missing: ${phrase}`);
  }
}

const authTests = fs.readFileSync(path.join(root, "lib", "__tests__", "apiClient.test.ts"), "utf8");
const callTests = fs.readFileSync(
  path.join(root, "lib", "__tests__", "customerCallSync.test.ts"),
  "utf8",
);
const sessionTests = fs.readFileSync(path.join(root, "lib", "__tests__", "auth.test.ts"), "utf8");
for (const phrase of [
  "does not call the session handler when logout itself returns 401",
  "does not log the session out when login fails offline",
  "refreshes an expired access token once for concurrent 401s",
  "drops a shared request when the session changes",
  "omits Authorization header when no token",
]) {
  if (!authTests.includes(phrase)) failures.push(`auth tests are missing: ${phrase}`);
}
if (!callTests.includes("does not upload call logs before a session exists")) {
  failures.push("calling tests are missing the signed-out call-log check");
}
for (const phrase of [
  "restores the session from secure storage after a process restart",
  "keeps the stored session when refresh fails because the device is offline",
]) {
  if (!sessionTests.includes(phrase)) failures.push(`session tests are missing: ${phrase}`);
}

walk(root);

const callingScreen = fs.readFileSync(path.join(root, "screens", "CallingDataScreen.tsx"), "utf8");
const listStart = callingScreen.indexOf('testID="calling-data-list"');
const listOpen = listStart >= 0 ? callingScreen.lastIndexOf("<FlatList", listStart) : -1;
const listTag = listOpen >= 0 ? callingScreen.slice(listOpen, listOpen + 1800) : "";
if (listOpen < 0 || listTag.includes("ListHeaderComponent")) {
  failures.push("CallingDataScreen keeps a header inside the scrolling list");
}
if (/onContentSizeChange=\{[\s\S]{0,240}scrollTo/.test(callingScreen)) {
  failures.push("CallingDataScreen writes content size back into the scroll offset");
}
if (/<FlatList[^>]*\bkey=\{/.test(listTag)) {
  failures.push("CallingDataScreen gives the list a changing key");
}
const network = fs.readFileSync(path.join(root, "providers", "network-provider.tsx"), "utf8");
if (!network.includes('position: "absolute"') || !network.includes("<QueryErrorBanner />")) {
  failures.push("the refresh banner still changes the list viewport");
}

if (failures.length > 0) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("Mobile rendering stability checks passed.");
