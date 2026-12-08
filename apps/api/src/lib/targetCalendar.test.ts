import { describe, expect, it } from "vitest";
import {
  isTargetWorkingDay,
  nextMonthStart,
  nextWorkingDay,
  parseTargetMoney,
} from "./targetCalendar.js";

describe("target calendar", () => {
  it("moves Tuesday through Saturday to the next day and Sunday or Monday to Tuesday", () => {
    expect(nextWorkingDay("2026-12-08")).toBe("2026-12-09");
    expect(nextWorkingDay("2026-12-12")).toBe("2026-12-13");
    expect(nextWorkingDay("2026-12-13")).toBe("2026-12-15");
    expect(nextWorkingDay("2026-12-14")).toBe("2026-12-15");
  });

  it("crosses month and year boundaries", () => {
    expect(nextMonthStart("2026-01-31")).toBe("2026-02-01");
    expect(nextMonthStart("2026-12-31")).toBe("2027-01-01");
  });

  it("treats Monday as the weekly off", () => {
    expect(isTargetWorkingDay("2026-12-14")).toBe(false);
    expect(isTargetWorkingDay("2026-12-13")).toBe(true);
  });

  it("rejects non-finite and over-precise money and keeps zero", () => {
    expect(parseTargetMoney(0)).toBe("0.00");
    expect(parseTargetMoney(null)).toBeNull();
    expect(parseTargetMoney("500000")).toBe("500000.00");
    expect(() => parseTargetMoney(Number.NaN)).toThrow(/invalid/);
    expect(() => parseTargetMoney(Number.POSITIVE_INFINITY)).toThrow(/invalid/);
    expect(() => parseTargetMoney(-1)).toThrow(/invalid/);
    expect(() => parseTargetMoney(1.239)).toThrow(/precision/);
  });
});
