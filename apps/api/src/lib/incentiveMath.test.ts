import { describe, expect, it } from "vitest";
import {
  type IncentiveDeal,
  collectionRelease,
  slabIncentive,
  splitEsop,
  summarizeAgentIncentive,
} from "./incentiveMath.js";

const basic = 100_000;

function deal(
  overrides: Partial<IncentiveDeal> & Pick<IncentiveDeal, "id" | "shares">,
): IncentiveDeal {
  return {
    tcfCode: overrides.id,
    status: "approved",
    invoiceStatus: "collected",
    netRevenue: 0,
    convertible: false,
    ...overrides,
  };
}

describe("slabIncentive", () => {
  it("pays nothing at or below the eligibility target", () => {
    const atTarget = slabIncentive({
      achievedNr: basic * 5,
      monthlyBasic: basic,
      multiplier: 5,
      tillRate: 0.05,
      aboveRate: 0.15,
    });
    expect(atTarget.incentive).toBe(0);
    expect(atTarget.eligibilityTarget).toBe(500_000);
    const below = slabIncentive({
      achievedNr: basic * 5 - 1,
      monthlyBasic: basic,
      multiplier: 5,
      tillRate: 0.05,
      aboveRate: 0.15,
    });
    expect(below.incentive).toBe(0);
  });

  it("pays the above-target percent only on the excess", () => {
    const result = slabIncentive({
      achievedNr: 600_000,
      monthlyBasic: basic,
      multiplier: 5,
      tillRate: 0.05,
      aboveRate: 0.15,
    });
    expect(result.incentive).toBe(40_000);
    expect(result.tillIncentive).toBe(25_000);
    expect(result.aboveIncentive).toBe(15_000);
    expect(result.unresolved).toBeNull();
    const split = splitEsop(result.incentive);
    expect(split.esop).toBe(8_000);
    expect(split.cash).toBe(32_000);
  });

  it("uses the base percent for convertible excess", () => {
    const result = slabIncentive({
      achievedNr: 600_000,
      convertibleNr: 600_000,
      monthlyBasic: basic,
      multiplier: 5,
      tillRate: 0.05,
      aboveRate: 0.15,
    });
    expect(result.incentive).toBe(30_000);
    expect(result.tillIncentive).toBe(30_000);
    expect(result.aboveIncentive).toBe(0);
  });

  it("does not calculate a month that mixes regular and convertible revenue", () => {
    const result = slabIncentive({
      achievedNr: 700_000,
      convertibleNr: 100_000,
      monthlyBasic: basic,
      multiplier: 5,
      tillRate: 0.05,
      aboveRate: 0.15,
    });
    expect(result.unresolved).toBe("mixed_revenue");
    expect(result.incentive).toBe(0);
  });
});

describe("summarizeAgentIncentive", () => {
  it("ignores a TCF that is not admin-approved", () => {
    const payout = summarizeAgentIncentive({
      agentId: "agent",
      band: "NE",
      monthlyBasic: basic,
      deals: [
        deal({
          id: "draft",
          status: "pending_approval",
          netRevenue: 2_000_000,
          shares: [{ userId: "agent", sharePercent: 100 }],
        }),
      ],
    });
    expect(payout.countedSelfNr).toBe(0);
    expect(payout.earned).toBe(0);
    expect(payout.provisional).toBe(0);
    expect(payout.due).toBe(0);
  });

  it("keeps an approved but uncollected deal provisional", () => {
    const payout = summarizeAgentIncentive({
      agentId: "agent",
      band: "NE",
      monthlyBasic: basic,
      deals: [
        deal({
          id: "open",
          invoiceStatus: "raised",
          netRevenue: 600_000,
          shares: [{ userId: "agent", sharePercent: 100 }],
        }),
      ],
    });
    expect(payout.countedSelfNr).toBe(600_000);
    expect(payout.confirmSelfNr).toBe(0);
    expect(payout.provisional).toBe(40_000);
    expect(payout.earned).toBe(0);
    expect(payout.due).toBe(0);
  });

  it("excludes a shared deal from a leader's self-business incentive", () => {
    const payout = summarizeAgentIncentive({
      agentId: "leader",
      band: "N1",
      monthlyBasic: basic,
      deals: [
        deal({
          id: "shared",
          netRevenue: 1_000_000,
          shares: [
            { userId: "leader", sharePercent: 50 },
            { userId: "agent", sharePercent: 50 },
          ],
        }),
      ],
    });
    expect(payout.countedSelfNr).toBe(500_000);
    expect(payout.earned).toBe(0);
    expect(payout.deals[0]?.exclusive).toBe(false);
  });

  it("earns the excess once the invoice is collected", () => {
    const payout = summarizeAgentIncentive({
      agentId: "agent",
      band: "N0",
      monthlyBasic: basic,
      deals: [
        deal({
          id: "won",
          netRevenue: 600_000,
          shares: [{ userId: "agent", sharePercent: 100 }],
        }),
      ],
    });
    expect(payout.earned).toBe(40_000);
    expect(payout.esop).toBe(8_000);
    expect(payout.cash).toBe(32_000);
    expect(payout.due).toBe(40_000);
    expect(payout.collectionEligible).toBe(40_000);
    expect(payout.provisional).toBe(0);
  });

  it("uses the combined team salary, including the N2 leader", () => {
    const payout = summarizeAgentIncentive({
      agentId: "leader",
      band: "N2",
      monthlyBasic: 100_000,
      deals: [
        deal({
          id: "leader-deal",
          netRevenue: 500_000,
          shares: [{ userId: "leader", sharePercent: 100 }],
        }),
      ],
      team: [
        {
          userId: "member",
          monthlyBasic: 80_000,
          deals: [
            deal({
              id: "member-deal",
              netRevenue: 700_000,
              shares: [{ userId: "member", sharePercent: 100 }],
            }),
          ],
        },
      ],
    });
    expect(payout.teamGrossSalary).toBe(180_000);
    expect(payout.eligibilityTarget).toBe(720_000);
    expect(payout.achievedNr).toBe(1_200_000);
    expect(payout.tillIncentive).toBe(21_600);
    expect(payout.aboveIncentive).toBe(33_600);
    expect(payout.earned).toBe(55_200);
  });

  it("pays the N1 mentor bonus only above 6x team salary, excluding the N1", () => {
    const memberDeal = (net: number) => [
      deal({
        id: "member",
        netRevenue: net,
        shares: [{ userId: "member", sharePercent: 100 }],
      }),
    ];
    const below = summarizeAgentIncentive({
      agentId: "n1",
      band: "N1",
      monthlyBasic: 200_000,
      deals: [],
      team: [{ userId: "member", monthlyBasic: 100_000, deals: memberDeal(600_000) }],
    });
    expect(below.mentorBonusStatus).toBe("below_threshold");
    expect(below.n1TeamKicker).toBe(0);
    expect(below.due).toBe(0);

    const above = summarizeAgentIncentive({
      agentId: "n1",
      band: "N1",
      monthlyBasic: 200_000,
      deals: [],
      team: [{ userId: "member", monthlyBasic: 100_000, deals: memberDeal(600_001) }],
    });
    expect(above.confirmTeamNr).toBe(600_001);
    expect(above.mentorBonusStatus).toBe("calculated_collection_pending");
    expect(above.n1TeamKicker).toBe(2_500);
    expect(above.earned).toBe(0);
    expect(above.esop).toBe(0);
  });

  it("scales collected net revenue and ignores a repeated collection key", () => {
    const payout = summarizeAgentIncentive({
      agentId: "agent",
      band: "NE",
      monthlyBasic: basic,
      deals: [
        deal({
          id: "part",
          netRevenue: 1_000_000,
          collectedFraction: 0.6,
          invoiceStatus: "raised",
          shares: [{ userId: "agent", sharePercent: 100 }],
        }),
      ],
    });
    expect(payout.achievedNr).toBe(600_000);
    expect(payout.earned).toBe(40_000);
    expect(payout.pendingCollection).toBeGreaterThan(0);
    const first = collectionRelease({
      earned: payout.earned,
      priorReleased: 0,
      idempotencyKey: "col-1",
      seenKeys: [],
    });
    const second = collectionRelease({
      earned: payout.earned,
      priorReleased: first.release,
      idempotencyKey: "col-1",
      seenKeys: ["col-1"],
    });
    expect(first.accepted).toBe(true);
    expect(first.release).toBe(40_000);
    expect(second.accepted).toBe(false);
    expect(second.release).toBe(0);
  });
});
