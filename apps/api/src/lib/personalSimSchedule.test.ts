import { describe, expect, it } from "vitest";
import { DEFAULT_PERSONAL_SIM_SCHEDULE, addWorkingMinutes } from "./personalSimSchedule.js";

function at(iso: string): Date {
  return new Date(iso);
}

describe("personal SIM working deadline", () => {
  it("counts thirty minutes inside Tuesday office hours", () => {
    const due = addWorkingMinutes(at("2026-06-02T04:30:00.000Z"), DEFAULT_PERSONAL_SIM_SCHEDULE);
    expect(due.toISOString()).toBe("2026-06-02T05:00:00.000Z");
  });

  it("carries the remainder to the next working morning", () => {
    const due = addWorkingMinutes(at("2026-06-02T13:20:00.000Z"), DEFAULT_PERSONAL_SIM_SCHEDULE);
    expect(due.toISOString()).toBe("2026-06-03T04:50:00.000Z");
  });

  it("skips Monday and starts at Tuesday open", () => {
    const due = addWorkingMinutes(at("2026-06-01T06:30:00.000Z"), DEFAULT_PERSONAL_SIM_SCHEDULE);
    expect(due.toISOString()).toBe("2026-06-02T05:00:00.000Z");
  });

  it("carries Sunday evening across Monday to Tuesday", () => {
    const due = addWorkingMinutes(at("2026-06-07T13:20:00.000Z"), DEFAULT_PERSONAL_SIM_SCHEDULE);
    expect(due.toISOString()).toBe("2026-06-09T04:50:00.000Z");
  });
});
