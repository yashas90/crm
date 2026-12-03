import { describe, expect, it } from "vitest";
import { jobAdvisoryKeys } from "./advisoryLock.js";

describe("jobAdvisoryKeys", () => {
  it("is stable and distinct per job id", () => {
    const first = jobAdvisoryKeys("age-out-new-leads");
    expect(jobAdvisoryKeys("age-out-new-leads")).toEqual(first);
    expect(jobAdvisoryKeys("purge-expired-leads")).not.toEqual(first);
    expect(Number.isInteger(first.key1)).toBe(true);
    expect(Number.isInteger(first.key2)).toBe(true);
    expect(first.key1).toBeGreaterThanOrEqual(-2147483648);
    expect(first.key1).toBeLessThanOrEqual(2147483647);
  });
});
