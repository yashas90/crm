import { workspaceTargetText } from "../workspaceTargets";

describe("workspace target payload", () => {
  it("keeps unconfigured targets distinct from explicit zero", () => {
    expect(
      workspaceTargetText({
        dailyCalls: { configured: false, actual: 0, target: null, state: "unconfigured" },
        monthlyCalls: { configured: true, actual: 0, target: 0, state: "explicit_zero" },
      }),
    ).toContain("Daily attempts not set");
    expect(
      workspaceTargetText({ monthlyCalls: { configured: true, target: 0, actual: 0 } }),
    ).toContain("Monthly calls 0/0");
  });

  it("shows daily and monthly figures, pending dates, and unavailable bookings", () => {
    const text = workspaceTargetText({
      mandatoryDailyAssessment: true,
      pendingDaily: "2026-12-09",
      pendingMonthly: "2027-01-01",
      dailyCalls: { configured: true, actual: 4, target: 200 },
      monthlyCalls: { configured: true, actual: 36, target: 80 },
      monthlyBookings: { configured: true, target: 4, actualState: "unavailable" },
    });
    expect(text).toContain("Daily attempts 4/200");
    expect(text).toContain("Monthly calls 36/80");
    expect(text).toContain("Next daily 2026-12-09");
    expect(text).toContain("Next monthly 2027-01-01");
    expect(text).toContain("Booking achievement unavailable");
    expect(text).not.toContain("Monday");
  });

  it("shows Monday actuals without a required daily comparison", () => {
    expect(
      workspaceTargetText({
        mandatoryDailyAssessment: false,
        dailyCalls: { configured: false, actual: 3, target: null },
        monthlyBookings: { actualState: "unavailable" },
      }),
    ).toContain("Monday actuals are shown. Daily achievement is not required.");
  });
});
