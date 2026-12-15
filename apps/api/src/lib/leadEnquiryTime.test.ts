import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { LATEST_ENQUIRY_AT_SQL } from "./leadEnquiryTime.js";
import {
  metaGraphPullPaused,
  pauseMetaGraphPull,
  resetMetaGraphPullPause,
} from "./metaRateLimitPause.js";

describe("lead enquiry sort source", () => {
  it("orders the id page by enquiry time before limit and offset", () => {
    const dir = path.dirname(fileURLToPath(import.meta.url));
    const source = readFileSync(path.join(dir, "../services/leadService.ts"), "utf8");
    const listStart = source.indexOf("async listLeads");
    const listEnd = source.indexOf("async createLead", listStart);
    const list = source.slice(listStart, listEnd);
    const orderAt = list.indexOf("LATEST_ENQUIRY_AT_SQL");
    const limitAt = list.indexOf(".limit(pageSize)");
    expect(orderAt).toBeGreaterThan(0);
    expect(limitAt).toBeGreaterThan(orderAt);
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
});
