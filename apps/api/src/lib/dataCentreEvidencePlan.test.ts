import { describe, expect, it } from "vitest";
import { dataCentreEvidencePlan } from "./dataCentreEvidencePlan.js";

describe("data centre evidence plan", () => {
  it("stores a connected outgoing attempt without closing an escalation", () => {
    expect(
      dataCentreEvidencePlan({
        direction: "outgoing",
        durationSeconds: 12,
        technicalFailure: false,
      }),
    ).toEqual({
      eligible: true,
      ineligibilityReason: null,
      recordCall: true,
      resolveEscalation: false,
    });
  });

  it("stores a zero-duration outgoing attempt as not connected", () => {
    expect(
      dataCentreEvidencePlan({
        direction: "outgoing",
        durationSeconds: 0,
        technicalFailure: false,
      }),
    ).toEqual({
      eligible: false,
      ineligibilityReason: "zero_duration",
      recordCall: true,
      resolveEscalation: false,
    });
  });

  it("keeps an incoming call out of outbound escalation", () => {
    expect(
      dataCentreEvidencePlan({
        direction: "incoming",
        durationSeconds: 8,
        technicalFailure: false,
      }).resolveEscalation,
    ).toBe(false);
    expect(
      dataCentreEvidencePlan({
        direction: "incoming",
        durationSeconds: 0,
        technicalFailure: false,
      }),
    ).toMatchObject({ eligible: false, ineligibilityReason: "missed", resolveEscalation: false });
  });
});
