import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("morning brief appraisal presentation", () => {
  it("uses the appraisal service instead of an uncredited designation-less summary", () => {
    const source = readFileSync(new URL("./morningBriefService.ts", import.meta.url), "utf8");
    expect(source).toContain("createIncentiveService(db).appraisal");
    expect(source).not.toContain("appraisalResult(");
  });
});
