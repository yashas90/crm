import { describe, expect, it } from "vitest";
import { MetaGraphApiError } from "./metaGraphClient.js";
import { classifyMetaLeadFailure, isPermanentMetaFailureMessage } from "./metaLeadFailure.js";
import { MetaGraphCooldownError } from "./metaRateLimitPause.js";

describe("classifyMetaLeadFailure", () => {
  it("treats the calling-data overlap as a permanent database constraint", () => {
    const error = Object.assign(new Error("Failed query: insert into leads"), {
      cause: Object.assign(new Error("phone still in calling data"), { code: "23514" }),
    });
    const failure = classifyMetaLeadFailure(error);
    expect(failure.permanent).toBe(true);
    expect(failure.kind).toBe("database_constraint");
    expect(failure.summary).toContain("leads_no_calling_data_overlap");
    expect(failure.summary).not.toContain("insert into");
  });

  it("keeps a Graph cooldown and a page rate limit temporary", () => {
    expect(classifyMetaLeadFailure(new MetaGraphCooldownError()).kind).toBe("rate_limit");
    expect(
      classifyMetaLeadFailure(new MetaGraphApiError("limit", 400, { code: 80005 })).permanent,
    ).toBe(false);
  });

  it("keeps a page permission failure from being retried", () => {
    const failure = classifyMetaLeadFailure(
      new MetaGraphApiError("permission", 400, { code: 190 }),
    );
    expect(failure.kind).toBe("permanent_authorization");
    expect(failure.permanent).toBe(true);
  });

  it("recognizes a stored permanent marker", () => {
    expect(isPermanentMetaFailureMessage("permanent database constraint: 23514")).toBe(true);
    expect(isPermanentMetaFailureMessage("database rejected the lead write (23514)")).toBe(false);
  });
});
