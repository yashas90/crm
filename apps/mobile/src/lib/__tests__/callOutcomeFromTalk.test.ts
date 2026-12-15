import { decideAutoLog, outcomeFromTalkSeconds } from "@/lib/callOutcomeFromTalk";

describe("outcomeFromTalkSeconds", () => {
  it("maps measured talk of at least 3 seconds to answered", () => {
    expect(outcomeFromTalkSeconds(3)).toBe("answered");
    expect(outcomeFromTalkSeconds(42)).toBe("answered");
  });

  it("keeps the existing short-talk mapping for a duration the caller already measured", () => {
    expect(outcomeFromTalkSeconds(0)).toBe("no_answer");
    expect(outcomeFromTalkSeconds(1)).toBe("no_answer");
    expect(outcomeFromTalkSeconds(2)).toBe("no_answer");
  });
});

describe("decideAutoLog", () => {
  it.each(["unavailable", "permission_denied", "read_failed", "no_match", "ambiguous"] as const)(
    "does not create an operational call for %s",
    (kind) => {
      expect(decideAutoLog({ kind })).toEqual({ log: false, reason: kind });
    },
  );

  it("counts a zero-duration outgoing row the handset recorded as not connected", () => {
    expect(decideAutoLog({ kind: "outgoing", durationSeconds: 0, callLogId: "row-0" })).toEqual({
      log: true,
      durationSeconds: 0,
      outcome: "no_answer",
    });
  });

  it("logs a positive outgoing duration with the existing talk rule", () => {
    expect(decideAutoLog({ kind: "outgoing", durationSeconds: 12 })).toEqual({
      log: true,
      durationSeconds: 12,
      outcome: "answered",
    });
    expect(decideAutoLog({ kind: "outgoing", durationSeconds: 2 })).toEqual({
      log: true,
      durationSeconds: 2,
      outcome: "no_answer",
    });
  });
});
