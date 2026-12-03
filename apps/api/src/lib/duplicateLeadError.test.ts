import { describe, expect, it } from "vitest";
import { duplicateLeadErrorBody } from "./duplicateLeadError.js";

describe("duplicateLeadErrorBody", () => {
  it("hides the existing lead when the caller cannot view it", () => {
    expect(duplicateLeadErrorBody({ canViewExisting: false, existingLeadId: "lead-1" })).toEqual({
      code: "LEAD_DUPLICATE_PHONE",
      message: "Lead with this phone already exists",
    });
  });

  it("includes the lead id only for an authorized viewer", () => {
    expect(duplicateLeadErrorBody({ canViewExisting: true, existingLeadId: "lead-1" })).toEqual({
      code: "LEAD_DUPLICATE_PHONE",
      message: "Lead with this phone already exists",
      details: { existingLeadId: "lead-1" },
    });
  });
});
