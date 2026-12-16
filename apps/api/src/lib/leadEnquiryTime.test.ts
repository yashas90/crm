import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { LATEST_ENQUIRY_AT_SQL } from "./leadEnquiryTime.js";
import {
  isolateMetaPage,
  metaGraphPullPaused,
  metaLeadReadPaused,
  metaPageIsolated,
  metaPauseUntilMs,
  pauseMetaGraphPull,
  resetMetaGraphPullPause,
  restoreMetaGraphPause,
} from "./metaRateLimitPause.js";

describe("lead enquiry sort source", () => {
  it("orders the id page by enquiry time before limit and offset", () => {
    const dir = path.dirname(fileURLToPath(import.meta.url));
    const source = readFileSync(path.join(dir, "../services/leadService.ts"), "utf8");
    const listStart = source.indexOf("async listLeads");
    const listEnd = source.indexOf("async createLead", listStart);
    const list = source.slice(listStart, listEnd);
    const orderAt = list.indexOf("latest_enquiry");
    const limitAt = list.indexOf(".limit(pageSize)");
    expect(orderAt).toBeGreaterThan(0);
    expect(list).toContain("max(");
    expect(limitAt).toBeGreaterThan(orderAt);
    expect(list.indexOf("LATEST_ENQUIRY_AT_SQL")).toBeGreaterThan(limitAt);
    expect(list.indexOf("orderByFollowUp")).toBeLessThan(orderAt);
    expect(list.indexOf("slaOnly")).toBeLessThan(orderAt);
    expect(LATEST_ENQUIRY_AT_SQL).toContain("facebook_leads");
    expect(LATEST_ENQUIRY_AT_SQL).toContain("created_time");
    expect(LATEST_ENQUIRY_AT_SQL).not.toContain("updated_at");
  });
});

describe("meta graph pull pause", () => {
  it("skips scheduled pulls until the backoff window passes", () => {
    resetMetaGraphPullPause();
    expect(metaGraphPullPaused()).toBe(false);
    pauseMetaGraphPull(60_000);
    expect(metaGraphPullPaused()).toBe(true);
    resetMetaGraphPullPause();
    expect(metaGraphPullPaused()).toBe(false);
  });

  it("isolates one inaccessible page and leaves the others readable", () => {
    resetMetaGraphPullPause();
    isolateMetaPage("page-a", 15 * 60 * 1000);
    expect(metaPageIsolated("page-a")).toBe(true);
    expect(metaPageIsolated("page-b")).toBe(false);
    expect(metaGraphPullPaused()).toBe(false);
    expect(metaLeadReadPaused("page-a")).toBe(true);
    expect(metaLeadReadPaused("page-b")).toBe(false);
    resetMetaGraphPullPause();
  });

  it("restores a cooldown that is still in the future", () => {
    resetMetaGraphPullPause();
    const started = new Date(Date.now() - 60_000);
    expect(metaPauseUntilMs(started, 15 * 60)).toBeGreaterThan(Date.now());
    expect(metaPauseUntilMs(started, 30)).toBe(0);
    restoreMetaGraphPause(Date.now() + 15 * 60 * 1000, [
      { pageId: "page-a", until: Date.now() + 60_000 },
    ]);
    expect(metaGraphPullPaused()).toBe(true);
    expect(metaPageIsolated("page-a")).toBe(true);
    expect(metaPageIsolated("page-b")).toBe(false);
    resetMetaGraphPullPause();
  });

  it("ignores an expired global cooldown", () => {
    resetMetaGraphPullPause();
    const started = new Date(Date.now() - 20 * 60 * 1000);
    expect(metaPauseUntilMs(started, 900)).toBe(0);
    restoreMetaGraphPause(metaPauseUntilMs(started, 900), []);
    expect(metaGraphPullPaused()).toBe(false);
    expect(metaLeadReadPaused("healthy-page")).toBe(false);
    resetMetaGraphPullPause();
  });
});
