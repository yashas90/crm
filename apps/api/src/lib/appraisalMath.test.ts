import { describe, expect, it } from "vitest";
import {
  APPRAISAL_POLICY,
  appraisalContribution,
  appraisalEffectiveDate,
  appraisalResult,
  designationCovering,
} from "./appraisalMath.js";

const agent = "agent";
const leader = "leader";

describe("appraisalResult", () => {
  it("recommends no hike below the minimum", () => {
    const result = appraisalResult({
      agentId: agent,
      designation: "Real Estate Consultant",
      openingDesignation: "Real Estate Consultant",
      monthlyBasic: 50_000,
      deals: [
        {
          agentId: agent,
          status: "approved",
          invoiceStatus: "collected",
          sharePercent: 100,
          bookingOwnerId: agent,
        },
      ],
    });
    expect(result.mapped).toBe(true);
    expect(result.eligible).toBe(false);
    expect(result.hikeAmount).toBe(0);
    expect(result.recommendedBasic).toBe(50_000);
  });

  it("recommends a 10% hike when both minimums are met on collected invoices", () => {
    const deals = Array.from({ length: 5 }, () => ({
      agentId: agent,
      status: "approved" as const,
      invoiceStatus: "collected" as const,
      sharePercent: 100,
      bookingOwnerId: agent,
      credited: true,
    }));
    const result = appraisalResult({
      agentId: agent,
      designation: "Real Estate Consultant",
      openingDesignation: "Real Estate Consultant",
      monthlyBasic: 40_000,
      deals,
    });
    expect(result.countedSales).toBe(5);
    expect(result.countedUnits).toBe(5);
    expect(result.eligible).toBe(true);
    expect(result.hikeAmount).toBe(4_000);
    expect(result.recommendedBasic).toBe(44_000);
  });

  it("does not count an unapproved or uncollected TCF", () => {
    const contribution = appraisalContribution(
      [
        {
          agentId: agent,
          status: "pending_approval",
          invoiceStatus: "collected",
          sharePercent: 100,
          bookingOwnerId: agent,
        },
        {
          agentId: agent,
          status: "approved",
          invoiceStatus: "raised",
          sharePercent: 100,
          bookingOwnerId: agent,
        },
        {
          agentId: agent,
          status: "approved",
          invoiceStatus: "not_raised",
          sharePercent: 100,
          bookingOwnerId: agent,
        },
      ],
      agent,
    );
    expect(contribution.countedUnits).toBe(0);
    expect(contribution.countedSales).toBe(0);
  });

  it("leaves a shared sale pending and ignores another employee's closure", () => {
    const deals = [
      {
        agentId: agent,
        status: "approved" as const,
        invoiceStatus: "collected" as const,
        sharePercent: 50,
        bookingOwnerId: null,
      },
      {
        agentId: leader,
        status: "approved" as const,
        invoiceStatus: "collected" as const,
        sharePercent: 100,
        bookingOwnerId: leader,
        credited: true,
      },
    ];
    const agentCount = appraisalContribution(deals, agent);
    const leaderResult = appraisalResult({
      agentId: leader,
      designation: "Sales Manager",
      openingDesignation: "Sales Manager",
      monthlyBasic: 80_000,
      deals,
    });
    expect(agentCount.countedUnits).toBe(0);
    expect(agentCount.sharedPending).toBe(1);
    expect(leaderResult.countedUnits).toBe(1);
    expect(leaderResult.eligible).toBe(false);
  });

  it("uses the Bengaluru unit targets and can qualify again in a later quarter", () => {
    expect(APPRAISAL_POLICY.map((row) => [row.designation, row.minUnits])).toEqual([
      ["Senior Sales Manager", 7],
      ["Sales Manager", 6],
      ["Associate Sales Manager", 6],
      ["Senior Investment Manager", 6],
      ["Investment Manager", 5],
      ["Associate Investment Manager", 5],
      ["Senior Portfolio Manager", 5],
      ["Portfolio Manager", 5],
      ["Associate Portfolio Manager", 5],
      ["Senior Real Estate Consultant", 5],
      ["Real Estate Consultant", 5],
      ["Associate Real Estate Consultant", 5],
    ]);
    const deals = Array.from({ length: 7 }, () => ({
      agentId: agent,
      status: "approved" as const,
      invoiceStatus: "collected" as const,
      sharePercent: 100,
      bookingOwnerId: agent,
      credited: true,
    }));
    const first = appraisalResult({
      agentId: agent,
      designation: "Senior Sales Manager",
      openingDesignation: "Senior Sales Manager",
      monthlyBasic: 100_000,
      deals,
    });
    const second = appraisalResult({
      agentId: agent,
      designation: "Senior Sales Manager",
      openingDesignation: "Senior Sales Manager",
      monthlyBasic: 100_000,
      deals,
    });
    expect(first.eligible).toBe(true);
    expect(second.eligible).toBe(true);
    expect(first.hikeAmount).toBe(10_000);
    expect(first.payrollChanged).toBe(false);
    expect(first.collectionThreshold).toBe("full_collection");
  });

  it("uses the first day of the month after approval and ignores a missing opening designation", () => {
    expect(appraisalEffectiveDate("2026-03-15")).toBe("2026-04-01");
    expect(appraisalEffectiveDate("2026-12-02")).toBe("2027-01-01");
    const result = appraisalResult({
      agentId: agent,
      designation: "Sales Manager",
      openingDesignation: null,
      monthlyBasic: 80_000,
      deals: [],
    });
    expect(result.eligible).toBe(false);
    expect(result.payrollChanged).toBe(false);
  });

  it("does not map an unknown designation", () => {
    const result = appraisalResult({
      agentId: agent,
      designation: "Intern",
      openingDesignation: "Intern",
      monthlyBasic: 20_000,
      deals: [],
    });
    expect(result.mapped).toBe(false);
    expect(result.hikeAmount).toBe(0);
  });

  it("uses the designation that covers the quarter opening and leaves a gap pending", () => {
    const periods = [
      { designation: "Sales Manager", effectiveFrom: "2026-01-01", effectiveTo: "2026-04-01" },
      { designation: "Senior Sales Manager", effectiveFrom: "2026-04-01", effectiveTo: null },
    ];
    expect(designationCovering(periods, "2026-01-01")).toBe("Sales Manager");
    expect(designationCovering(periods, "2026-03-31")).toBe("Sales Manager");
    expect(designationCovering(periods, "2026-04-01")).toBe("Senior Sales Manager");
    expect(designationCovering([], "2026-04-01")).toBeNull();
  });
});
