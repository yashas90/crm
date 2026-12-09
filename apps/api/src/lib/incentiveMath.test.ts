import { describe, expect, it } from "vitest";
import {
  type IncentiveDeal,
  allocateInstallment,
  collectionRelease,
  collectionTiming,
  planAdjustment,
  proratedGross,
  recognizedCollection,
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

  it("splits one threshold across regular and convertible revenue", () => {
    const result = slabIncentive({
      achievedNr: 700_000,
      convertibleNr: 100_000,
      monthlyBasic: basic,
      multiplier: 5,
      tillRate: 0.05,
      aboveRate: 0.15,
    });
    expect(result.unresolved).toBeNull();
    expect(result.eligibilityTarget).toBe(500_000);
    expect(result.tillIncentive + result.aboveIncentive).toBe(result.incentive);
    expect(result.tillIncentive).toBe(26_428.57);
    expect(result.aboveIncentive).toBe(25_714.29);
    expect(result.incentive).toBe(52_142.86);
    const split = splitEsop(result.incentive);
    expect(split.cash).toBe(41_714.29);
    expect(split.esop).toBe(10_428.57);
    expect(split.cash + split.esop).toBe(result.incentive);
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
    expect(above.mentorBonusStatus).toBe("payable");
    expect(above.n1TeamKicker).toBe(2_500);
    expect(above.grossIncentive).toBe(0);
    expect(above.earned).toBe(2_500);
    expect(above.cash).toBe(2_000);
    expect(above.esop).toBe(500);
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

  it("keeps N3 at zero on the threshold and pays above it", () => {
    const at = slabIncentive({
      achievedNr: 300_000,
      monthlyBasic: 100_000,
      multiplier: 3,
      tillRate: 0.015,
      aboveRate: 0.05,
    });
    expect(at.incentive).toBe(0);
    const above = slabIncentive({
      achievedNr: 400_000,
      monthlyBasic: 100_000,
      multiplier: 3,
      tillRate: 0.015,
      aboveRate: 0.05,
    });
    expect(above.tillIncentive).toBe(4_500);
    expect(above.aboveIncentive).toBe(5_000);
    expect(above.incentive).toBe(9_500);
  });
});

describe("approved collection and adjustment rules", () => {
  it("keeps the earning month when collection falls in a later quarter", () => {
    expect(collectionTiming("2026-01", "2026-05-12")).toEqual({
      earningMonth: "2026-01",
      collectedOn: "2026-05-12",
      collectionQuarter: "2026-AMJ",
    });
  });

  it("prorates a mid-month salary by calendar days and rejects a gap", () => {
    const march = proratedGross(31, [
      { days: 10, monthlyGross: 100_000 },
      { days: 21, monthlyGross: 130_000 },
    ]);
    expect(march.pending).toBe(false);
    expect(march.gross).toBe(120_322.58);
    expect(proratedGross(31, [{ days: 10, monthlyGross: 100_000 }]).pending).toBe(true);
  });

  it("allocates an installment by share and rejects a duplicate or an overcollection", () => {
    const first = allocateInstallment({
      amount: 100,
      eligibleNet: 100,
      shares: [
        { userId: "a", sharePercent: 50 },
        { userId: "b", sharePercent: 50 },
      ],
      already: [],
      idempotencyKey: "inst-1",
      seenKeys: [],
    });
    expect(first.accepted).toBe(true);
    expect(first.allocations.map((row) => row.amount)).toEqual([50, 50]);
    const duplicate = allocateInstallment({
      amount: 100,
      eligibleNet: 100,
      shares: [{ userId: "a", sharePercent: 100 }],
      already: [],
      idempotencyKey: "inst-1",
      seenKeys: ["inst-1"],
    });
    expect(duplicate.accepted).toBe(false);
    const over = allocateInstallment({
      amount: 40,
      eligibleNet: 100,
      shares: [{ userId: "a", sharePercent: 100 }],
      already: [{ userId: "a", amount: 70 }],
      idempotencyKey: "inst-2",
      seenKeys: [],
    });
    expect(over.reason).toBe("overcollection");
  });

  it("records an adjustment without rewriting history or deducting salary", () => {
    const planned = planAdjustment({
      sourceId: "closure-1",
      amount: -500,
      reason: "Developer refund",
      actorId: "admin",
      at: "2026-05-01",
    });
    expect(planned.ok).toBe(true);
    if (planned.ok) {
      expect(planned.entry.rewritesHistory).toBe(false);
      expect(planned.entry.deductsSalary).toBe(false);
      expect(planned.entry.status).toBe("pending_approval");
    }
    expect(
      planAdjustment({ sourceId: "", amount: 10, reason: "", actorId: "admin", at: "2026-05-01" })
        .ok,
    ).toBe(false);
    expect(
      planAdjustment({
        sourceId: "closure-1",
        amount: Number.NaN,
        reason: "x",
        actorId: "admin",
        at: "2026-05-01",
      }).ok,
    ).toBe(false);
  });

  it("rejects non-finite money and keeps a legacy collected closure fully recognized", () => {
    expect(() =>
      slabIncentive({
        achievedNr: Number.NaN,
        monthlyBasic: basic,
        multiplier: 5,
        tillRate: 0.05,
        aboveRate: 0.15,
      }),
    ).toThrow(/unsupported monetary value/);
    expect(() => splitEsop(Number.POSITIVE_INFINITY)).toThrow(/unsupported monetary value/);
    expect(
      recognizedCollection({ invoiceStatus: "collected", netRevenue: 1000, installments: [] }),
    ).toEqual({ fraction: 1, releaseBlocked: true, legacyUnreconciled: true });
    expect(
      recognizedCollection({ invoiceStatus: "collected", netRevenue: 1000, installments: [400] }),
    ).toMatchObject({ fraction: 0.4, releaseBlocked: false, legacyUnreconciled: false });
    const pending = summarizeAgentIncentive({
      agentId: "agent",
      band: "NE",
      monthlyBasic: basic,
      deals: [],
      salaryPending: true,
    });
    expect(pending.salaryHistoryPending).toBe(true);
    expect(pending.earned).toBe(0);
    const legacy = summarizeAgentIncentive({
      agentId: "agent",
      band: "NE",
      monthlyBasic: basic,
      deals: [
        deal({
          id: "legacy",
          netRevenue: 600_000,
          releaseBlocked: true,
          shares: [{ userId: "agent", sharePercent: 100 }],
        }),
      ],
    });
    expect(legacy.countedSelfNr).toBe(600_000);
    expect(legacy.confirmSelfNr).toBe(0);
    expect(legacy.earned).toBe(0);
    expect(legacy.collectionEligible).toBe(0);
    expect(legacy.deals[0]?.releaseBlocked).toBe(true);
  });
});
