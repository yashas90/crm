import { describe, expect, it } from "vitest";
import { DASHBOARD_PREFIXES, isDashboardPath, isPublicPath } from "./dashboard-paths";

describe("web dashboard session middleware prefixes", () => {
  it("includes locations and calling-data shells", () => {
    expect(DASHBOARD_PREFIXES).toContain("/locations");
    expect(DASHBOARD_PREFIXES).toContain("/calling-data");
    expect(DASHBOARD_PREFIXES).toContain("/workspace");
    expect(DASHBOARD_PREFIXES).toContain("/developers");
    expect(isDashboardPath("/workspace")).toBe(true);
  });

  it("matches exact and nested location routes", () => {
    expect(isDashboardPath("/locations")).toBe(true);
    expect(isDashboardPath("/locations/history")).toBe(true);
    expect(isDashboardPath("/locations/settings")).toBe(true);
    expect(isDashboardPath("/locations/health")).toBe(true);
    expect(isDashboardPath("/locations/alerts")).toBe(true);
  });

  it("matches calling-data exact and nested paths", () => {
    expect(isDashboardPath("/calling-data")).toBe(true);
    expect(isDashboardPath("/calling-data/extra")).toBe(true);
    expect(isDashboardPath("/my-calling-data")).toBe(true);
  });

  it("does not treat unrelated paths as dashboard shells", () => {
    expect(isDashboardPath("/login")).toBe(false);
    expect(isDashboardPath("/api/locations/live")).toBe(false);
  });

  it("keeps public auth paths public", () => {
    expect(isPublicPath("/login")).toBe(true);
    expect(isPublicPath("/forgot-password")).toBe(true);
    expect(isPublicPath("/locations")).toBe(false);
    expect(isPublicPath("/calling-data")).toBe(false);
  });
});
