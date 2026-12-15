import { describe, expect, it } from "vitest";
import { latestIsoTimestamp } from "./callSyncStatus.js";

describe("latest customer call sync time", () => {
  it("uses the later of a device confirmation and a stored handset row", () => {
    expect(
      latestIsoTimestamp(["2026-12-15T08:00:00.000Z", new Date("2026-12-15T11:30:00.000Z"), null]),
    ).toBe("2026-12-15T11:30:00.000Z");
  });

  it("returns null when nothing has been confirmed", () => {
    expect(latestIsoTimestamp([null, undefined, "not-a-date"])).toBeNull();
  });
});
