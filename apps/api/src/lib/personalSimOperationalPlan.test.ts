import { describe, expect, it } from "vitest";
import { personalSimOperationalPlan } from "./personalSimOperationalPlan.js";

describe("personalSimOperationalPlan", () => {
  it("records a zero-duration outgoing attempt and does not verify it", () => {
    expect(
      personalSimOperationalPlan({
        currentEpisode: true,
        previousEpisode: false,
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

  it("records 1s and 2s calls as dialled and does not resolve escalation", () => {
    for (const durationSeconds of [1, 2]) {
      expect(
        personalSimOperationalPlan({
          currentEpisode: true,
          previousEpisode: false,
          durationSeconds,
          technicalFailure: false,
        }),
      ).toEqual({
        eligible: true,
        ineligibilityReason: null,
        recordCall: true,
        resolveEscalation: false,
      });
    }
  });

  it("verifies a connected call of at least 3 seconds", () => {
    expect(
      personalSimOperationalPlan({
        currentEpisode: true,
        previousEpisode: false,
        durationSeconds: 3,
        technicalFailure: false,
      }).resolveEscalation,
    ).toBe(true);
  });

  it("does not invent a call for a technical failure or a previous episode", () => {
    expect(
      personalSimOperationalPlan({
        currentEpisode: true,
        previousEpisode: false,
        durationSeconds: 8,
        technicalFailure: true,
      }).recordCall,
    ).toBe(false);
    expect(
      personalSimOperationalPlan({
        currentEpisode: false,
        previousEpisode: true,
        durationSeconds: 6,
        technicalFailure: false,
      }).recordCall,
    ).toBe(false);
  });
});
