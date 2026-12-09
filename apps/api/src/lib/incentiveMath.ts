/**
 * Incentive slabs (team-size bands, not authorization roles). D-P9-FIN-01..13.
 *
 * eligibilityTarget = salary basis * multiplier
 * Incentive is zero unless achieved net revenue is strictly above that target.
 * Once eligible, the base slab applies to the whole target (retroactive) and the
 * excess slab applies only to the amount above the target.
 *
 * Mixed regular and convertible revenue uses one combined threshold. The base
 * and excess amounts are split by each type's share of that revenue. Regular
 * excess uses the excess slab. Convertible revenue uses the base slab.
 *
 * N2 and N3 use combined team gross salary, including the leader.
 * N1 individual incentive uses unshared self business only.
 * The N1 mentor bonus is 10% of eligible members' base-slab incentives, and
 * only when collected team revenue is strictly above 6x combined gross
 * excluding the N1. It is paid with the same collection rule and 80/20 split,
 * and it is not added again as ordinary incentive.
 *
 * 80% cash and 20% ESOP apply to the calculated individual or team incentive.
 * ESOP is a record, not an issuance. Disbursement is quarterly and requires
 * an authorized disbursement row.
 */

export const INCENTIVE_BANDS = {
  NE: { multiplier: 5, tillRate: 0.05, aboveRate: 0.15, team: false },
  N0: { multiplier: 5, tillRate: 0.05, aboveRate: 0.15, team: false },
  N1: { multiplier: 5, tillRate: 0.05, aboveRate: 0.15, team: true },
  N2: { multiplier: 4, tillRate: 0.03, aboveRate: 0.07, team: true },
  N3: { multiplier: 3, tillRate: 0.015, aboveRate: 0.05, team: true },
} as const;

export type IncentiveBand = keyof typeof INCENTIVE_BANDS;

export const ESOP_RATE = 0.2;
export const CASH_RATE = 0.8;
export const N1_TEAM_KICKER_RATE = 0.1;
export const N1_TEAM_MEMBER_MULTIPLE = 6;

const MONEY = (value: number) => Math.round(value * 100) / 100;

export function isIncentiveBand(value: string | null | undefined): value is IncentiveBand {
  return value === "NE" || value === "N0" || value === "N1" || value === "N2" || value === "N3";
}

export type InvoiceStatus = "not_raised" | "raised" | "collected";
export type TcfStatus = "draft" | "pending_approval" | "approved" | "rejected";

export type IncentiveShare = { userId: string; sharePercent: number };

export type IncentiveDeal = {
  id: string;
  tcfCode: string;
  status: TcfStatus;
  invoiceStatus: InvoiceStatus;
  netRevenue: number;
  /** Collected portion of net revenue, 0 to 1. Omitted means the invoice status. */
  collectedFraction?: number;
  /** Legacy collected rows stay recognized and unpaid until a proven installment exists. */
  releaseBlocked?: boolean;
  convertible: boolean;
  bookingId?: string | null;
  closedOn?: string | null;
  productName?: string | null;
  shares: IncentiveShare[];
};

export type SlabIncentive = {
  eligibilityTarget: number;
  incentive: number;
  tillIncentive: number;
  aboveIncentive: number;
  tillRate: number;
  aboveRate: number;
  unresolved: null;
};

function paise(value: number) {
  if (!Number.isFinite(value) || value <= 0) return 0n;
  return BigInt(Math.round(value * 100));
}

function assertMoney(value: number) {
  if (!Number.isFinite(value)) throw new Error("unsupported monetary value");
}

function rupees(value: bigint) {
  return Number(value) / 100;
}

function rateBps(rate: number) {
  return BigInt(Math.round(rate * 10000));
}

/** Round half up, once, for a nonnegative rational. */
function divRoundHalfUp(numerator: bigint, denominator: bigint) {
  if (denominator <= 0n) return 0n;
  return (numerator + denominator / 2n) / denominator;
}

/** Split an integer total by weights. The parts sum to the total. */
export function allocatePaise(total: bigint, weights: bigint[]) {
  const sum = weights.reduce((totalWeight, weight) => totalWeight + weight, 0n);
  if (total <= 0n || sum <= 0n) return weights.map(() => 0n);
  const parts = weights.map((weight) => (total * (weight > 0n ? weight : 0n)) / sum);
  let left = total - parts.reduce((totalParts, part) => totalParts + part, 0n);
  const order = weights
    .map((weight, index) => ({
      index,
      remainder: total * (weight > 0n ? weight : 0n) - parts[index]! * sum,
    }))
    .sort((leftPart, rightPart) =>
      leftPart.remainder === rightPart.remainder
        ? leftPart.index - rightPart.index
        : leftPart.remainder > rightPart.remainder
          ? -1
          : 1,
    );
  let cursor = 0;
  while (left > 0n) {
    parts[order[cursor % order.length]!.index]! += 1n;
    left -= 1n;
    cursor += 1;
  }
  return parts;
}

/**
 * Zero at or below the target. Above it, one threshold covers regular and
 * convertible revenue. Base and excess are split by revenue share.
 */
export function slabIncentive(input: {
  achievedNr: number;
  monthlyBasic: number;
  multiplier: number;
  tillRate: number;
  aboveRate: number;
  convertibleNr?: number;
}): SlabIncentive {
  assertMoney(input.achievedNr);
  assertMoney(input.monthlyBasic);
  assertMoney(input.convertibleNr ?? 0);
  assertMoney(input.tillRate);
  assertMoney(input.aboveRate);
  const eligibilityTarget = paise(Math.max(0, input.monthlyBasic)) * BigInt(input.multiplier);
  const achievedNr = paise(input.achievedNr);
  const convertibleNr =
    paise(input.convertibleNr ?? 0) > achievedNr ? achievedNr : paise(input.convertibleNr ?? 0);
  const standardNr = achievedNr - convertibleNr;
  const rates = { tillRate: input.tillRate, aboveRate: input.aboveRate, unresolved: null as null };
  if (achievedNr <= eligibilityTarget) {
    return {
      eligibilityTarget: rupees(eligibilityTarget),
      incentive: 0,
      tillIncentive: 0,
      aboveIncentive: 0,
      ...rates,
    };
  }
  const excess = achievedNr - eligibilityTarget;
  const tillBps = rateBps(input.tillRate);
  const aboveBps = rateBps(input.aboveRate);
  const denominator = 10000n * achievedNr;
  const tillNumerator = eligibilityTarget * tillBps * achievedNr + excess * convertibleNr * tillBps;
  const aboveNumerator = excess * standardNr * aboveBps;
  const incentivePaise = divRoundHalfUp(tillNumerator + aboveNumerator, denominator);
  const tillPaise = divRoundHalfUp(tillNumerator, denominator);
  const abovePaise = incentivePaise - tillPaise;
  return {
    eligibilityTarget: rupees(eligibilityTarget),
    incentive: rupees(incentivePaise),
    tillIncentive: rupees(tillPaise),
    aboveIncentive: rupees(abovePaise),
    ...rates,
  };
}

export function collectionFraction(deal: IncentiveDeal) {
  if (deal.releaseBlocked) return 0;
  if (deal.collectedFraction != null) {
    assertMoney(deal.collectedFraction);
    return Math.min(1, Math.max(0, deal.collectedFraction));
  }
  return deal.invoiceStatus === "collected" ? 1 : 0;
}

/**
 * A collected invoice with no installment rows is fully recognized and stays
 * unpaid. New installments stay closed. Reconciliation is deferred.
 * Once any installment exists, only the installment sum is collected.
 */
export function recognizedCollection(input: {
  invoiceStatus: InvoiceStatus;
  netRevenue: number;
  installments: number[];
}) {
  assertMoney(input.netRevenue);
  for (const amount of input.installments) assertMoney(amount);
  if (input.installments.length > 0) {
    const paid = input.installments.reduce((sum, amount) => sum + amount, 0);
    const fraction = input.netRevenue > 0 ? Math.min(1, paid / input.netRevenue) : 0;
    return { fraction, releaseBlocked: false, legacyUnreconciled: false };
  }
  if (input.invoiceStatus === "collected") {
    return { fraction: 1, releaseBlocked: true, legacyUnreconciled: true };
  }
  return { fraction: 0, releaseBlocked: false, legacyUnreconciled: false };
}

/** A repeated collection key releases nothing. It does not move money. */
export function collectionRelease(input: {
  earned: number;
  priorReleased: number;
  idempotencyKey: string;
  seenKeys: string[];
}) {
  if (input.seenKeys.includes(input.idempotencyKey)) {
    return { accepted: false as const, release: 0, reason: "duplicate" as const };
  }
  return {
    accepted: true as const,
    release: MONEY(Math.max(0, input.earned) - Math.max(0, input.priorReleased)),
    reason: "ok" as const,
  };
}

export function splitEsop(incentive: number) {
  if (!Number.isFinite(incentive)) throw new Error("unsupported monetary value");
  const amount = paise(Math.max(0, incentive));
  const cash = divRoundHalfUp(amount * 80n, 100n);
  return { cash: rupees(cash), esop: rupees(amount - cash) };
}

export function shareOf(deal: IncentiveDeal, userId: string) {
  return deal.shares.find((share) => share.userId === userId)?.sharePercent ?? 0;
}

/** True when this person is the only participant (sole row or 100% and nobody else). */
export function isExclusiveSelfDeal(deal: IncentiveDeal, userId: string) {
  const active = deal.shares.filter((share) => share.sharePercent > 0);
  const mine = shareOf(deal, userId);
  if (mine <= 0) return false;
  const others = active.filter((share) => share.userId !== userId);
  return others.length === 0;
}

export function attributedNr(deal: IncentiveDeal, userId: string) {
  return MONEY((Math.max(0, deal.netRevenue) * shareOf(deal, userId)) / 100);
}

function approved(deal: IncentiveDeal) {
  return deal.status === "approved";
}

function collected(deal: IncentiveDeal) {
  return approved(deal) && collectionFraction(deal) > 0;
}

function nrFor(
  deals: IncentiveDeal[],
  userId: string,
  mode: "counted" | "confirm",
  exclusiveOnly: boolean,
) {
  let standard = 0;
  let convertible = 0;
  for (const deal of deals) {
    const include = mode === "confirm" ? collected(deal) : approved(deal);
    if (!include) continue;
    if (exclusiveOnly && !isExclusiveSelfDeal(deal, userId)) continue;
    const amount =
      mode === "confirm"
        ? MONEY(attributedNr(deal, userId) * collectionFraction(deal))
        : attributedNr(deal, userId);
    if (deal.convertible) convertible += amount;
    else standard += amount;
  }
  return {
    standard: MONEY(standard),
    convertible: MONEY(convertible),
    total: MONEY(standard + convertible),
  };
}

export type AgentPayout = {
  countedSelfNr: number;
  countedTeamNr: number;
  confirmSelfNr: number;
  confirmTeamNr: number;
  provisional: number;
  earned: number;
  provisionalEsop: number;
  provisionalCash: number;
  esop: number;
  cash: number;
  payAdv: number;
  due: number;
  n1TeamKicker: number;
  mentorBonusStatus: "not_applicable" | "below_threshold" | "payable";
  teamGrossSalary: number | null;
  salaryHistoryPending: boolean;
  mixedRevenuePending: boolean;
  collectionEligible: number;
  pendingCollection: number;
  eligibilityTarget: number;
  tillRate: number;
  aboveRate: number;
  tillIncentive: number;
  aboveIncentive: number;
  grossIncentive: number;
  achievedNr: number;
  achievementPercent: number;
  deals: {
    id: string;
    tcfCode: string;
    countedNr: number;
    confirmNr: number;
    exclusive: boolean;
    invoiceStatus: InvoiceStatus;
    releaseBlocked: boolean;
  }[];
};

export function summarizeAgentIncentive(input: {
  agentId: string;
  band: IncentiveBand | null;
  monthlyBasic: number;
  deals: IncentiveDeal[];
  team?: {
    userId: string;
    monthlyBasic: number;
    salaryPending?: boolean;
    deals: IncentiveDeal[];
  }[];
  disbursedAmount?: number;
  salaryPending?: boolean;
}): AgentPayout {
  const salaryHistoryPending =
    input.salaryPending === true ||
    (input.team ?? []).some((member) => member.salaryPending === true);
  if (salaryHistoryPending) {
    return {
      countedSelfNr: 0,
      countedTeamNr: 0,
      confirmSelfNr: 0,
      confirmTeamNr: 0,
      provisional: 0,
      earned: 0,
      provisionalEsop: 0,
      provisionalCash: 0,
      esop: 0,
      cash: 0,
      payAdv: 0,
      due: 0,
      n1TeamKicker: 0,
      mentorBonusStatus: "not_applicable",
      teamGrossSalary: null,
      salaryHistoryPending: true,
      mixedRevenuePending: false,
      collectionEligible: 0,
      pendingCollection: 0,
      eligibilityTarget: 0,
      tillRate: 0,
      aboveRate: 0,
      tillIncentive: 0,
      aboveIncentive: 0,
      grossIncentive: 0,
      achievedNr: 0,
      achievementPercent: 0,
      deals: [],
    };
  }
  const band = input.band ? INCENTIVE_BANDS[input.band] : null;
  const leader = Boolean(band?.team);
  const countedSelf = nrFor(input.deals, input.agentId, "counted", false);
  const confirmSelf = nrFor(input.deals, input.agentId, "confirm", false);
  const formulaCounted = nrFor(input.deals, input.agentId, "counted", leader);
  const formulaConfirm = nrFor(input.deals, input.agentId, "confirm", leader);

  let countedTeam = 0;
  let confirmTeam = 0;
  let teamCountedStandard = 0;
  let teamCountedConvertible = 0;
  let teamConfirmStandard = 0;
  let teamConfirmConvertible = 0;
  let memberBase = 0;
  let countedMemberBase = 0;
  const members = (input.team ?? []).filter((member) => member.userId !== input.agentId);

  for (const member of members) {
    const memberCounted = nrFor(member.deals, member.userId, "counted", false);
    const memberConfirm = nrFor(member.deals, member.userId, "confirm", false);
    countedTeam += memberCounted.total;
    confirmTeam += memberConfirm.total;
    teamCountedStandard += memberCounted.standard;
    teamCountedConvertible += memberCounted.convertible;
    teamConfirmStandard += memberConfirm.standard;
    teamConfirmConvertible += memberConfirm.convertible;
    if (input.band !== "N1") continue;
    const base = slabIncentive({
      achievedNr: memberConfirm.total,
      monthlyBasic: member.monthlyBasic,
      multiplier: INCENTIVE_BANDS.N1.multiplier,
      tillRate: INCENTIVE_BANDS.N1.tillRate,
      aboveRate: INCENTIVE_BANDS.N1.aboveRate,
      convertibleNr: memberConfirm.convertible,
    });
    memberBase += base.tillIncentive;
    const countedBase = slabIncentive({
      achievedNr: memberCounted.total,
      monthlyBasic: member.monthlyBasic,
      multiplier: INCENTIVE_BANDS.N1.multiplier,
      tillRate: INCENTIVE_BANDS.N1.tillRate,
      aboveRate: INCENTIVE_BANDS.N1.aboveRate,
      convertibleNr: memberCounted.convertible,
    });
    countedMemberBase += countedBase.tillIncentive;
  }

  const teamSalaryExcludingLeader = MONEY(
    members.reduce((sum, member) => sum + Math.max(0, member.monthlyBasic), 0),
  );
  const teamGross = MONEY(Math.max(0, input.monthlyBasic) + teamSalaryExcludingLeader);
  let n1TeamKicker = 0;
  let countedMentor = 0;
  let mentorBonusStatus: AgentPayout["mentorBonusStatus"] = "not_applicable";
  if (input.band === "N1") {
    const gate = MONEY(teamSalaryExcludingLeader * N1_TEAM_MEMBER_MULTIPLE);
    if (confirmTeam > gate) {
      n1TeamKicker = MONEY(memberBase * N1_TEAM_KICKER_RATE);
      mentorBonusStatus = "payable";
    } else mentorBonusStatus = "below_threshold";
    if (countedTeam > gate) countedMentor = MONEY(countedMemberBase * N1_TEAM_KICKER_RATE);
  }

  const teamBand = input.band === "N2" || input.band === "N3";
  const rates = band ?? INCENTIVE_BANDS.NE;
  const salaryBasis = teamBand ? teamGross : input.monthlyBasic;
  const poolCounted = teamBand ? countedSelf : formulaCounted;
  const poolConfirm = teamBand ? confirmSelf : formulaConfirm;
  const personalCountedNr = teamBand
    ? {
        standard: poolCounted.standard + teamCountedStandard,
        convertible: poolCounted.convertible + teamCountedConvertible,
      }
    : poolCounted;
  const personalConfirmNr = teamBand
    ? {
        standard: poolConfirm.standard + teamConfirmStandard,
        convertible: poolConfirm.convertible + teamConfirmConvertible,
      }
    : poolConfirm;

  const blank = {
    eligibilityTarget: 0,
    incentive: 0,
    tillIncentive: 0,
    aboveIncentive: 0,
    tillRate: 0,
    aboveRate: 0,
    unresolved: null as SlabIncentive["unresolved"],
  };
  const countedCalc = band
    ? slabIncentive({
        achievedNr: personalCountedNr.standard + personalCountedNr.convertible,
        convertibleNr: personalCountedNr.convertible,
        monthlyBasic: salaryBasis,
        multiplier: rates.multiplier,
        tillRate: rates.tillRate,
        aboveRate: rates.aboveRate,
      })
    : blank;
  const earnedCalc = band
    ? slabIncentive({
        achievedNr: personalConfirmNr.standard + personalConfirmNr.convertible,
        convertibleNr: personalConfirmNr.convertible,
        monthlyBasic: salaryBasis,
        multiplier: rates.multiplier,
        tillRate: rates.tillRate,
        aboveRate: rates.aboveRate,
      })
    : { ...blank, eligibilityTarget: countedCalc.eligibilityTarget };

  const mixedRevenuePending = false;
  const slabEarned = MONEY(earnedCalc.incentive);
  const earned = MONEY(slabEarned + n1TeamKicker);
  const countedIncentive = MONEY(countedCalc.incentive + countedMentor);
  const provisional = MONEY(Math.max(0, countedIncentive - earned));
  const grossIncentive = slabEarned;
  const achievedNr = MONEY(personalConfirmNr.standard + personalConfirmNr.convertible);
  const achievementPercent =
    earnedCalc.eligibilityTarget > 0
      ? Math.round((achievedNr / earnedCalc.eligibilityTarget) * 10000) / 100
      : 0;
  const earnedSplit = splitEsop(earned);
  const provisionalSplit = splitEsop(provisional);
  const disbursed = MONEY(Math.max(0, input.disbursedAmount ?? 0));

  return {
    countedSelfNr: countedSelf.total,
    countedTeamNr: MONEY(countedTeam),
    confirmSelfNr: confirmSelf.total,
    confirmTeamNr: MONEY(confirmTeam),
    provisional,
    earned,
    provisionalEsop: provisionalSplit.esop,
    provisionalCash: provisionalSplit.cash,
    esop: earnedSplit.esop,
    cash: earnedSplit.cash,
    payAdv: earnedSplit.cash,
    due: MONEY(Math.max(0, earned - disbursed)),
    n1TeamKicker: MONEY(n1TeamKicker),
    mentorBonusStatus,
    teamGrossSalary: teamBand ? teamGross : null,
    salaryHistoryPending: false,
    mixedRevenuePending,
    collectionEligible: earned,
    pendingCollection: provisional,
    eligibilityTarget: countedCalc.eligibilityTarget,
    tillRate: rates.tillRate,
    aboveRate: rates.aboveRate,
    tillIncentive: earnedCalc.tillIncentive,
    aboveIncentive: earnedCalc.aboveIncentive,
    grossIncentive,
    achievedNr,
    achievementPercent,
    deals: input.deals.filter(approved).map((deal) => ({
      id: deal.id,
      tcfCode: deal.tcfCode,
      countedNr: attributedNr(deal, input.agentId),
      confirmNr: MONEY(attributedNr(deal, input.agentId) * collectionFraction(deal)),
      exclusive: isExclusiveSelfDeal(deal, input.agentId),
      invoiceStatus: deal.invoiceStatus,
      releaseBlocked: deal.releaseBlocked === true,
    })),
  };
}

export function proratedGross(
  daysInMonth: number,
  segments: { days: number; monthlyGross: number }[],
) {
  const covered = segments.reduce((sum, segment) => sum + segment.days, 0);
  if (!Number.isInteger(daysInMonth) || daysInMonth < 28 || covered !== daysInMonth) {
    return { gross: 0, pending: true as const };
  }
  let numerator = 0n;
  for (const segment of segments) {
    numerator += paise(segment.monthlyGross) * BigInt(segment.days);
  }
  return { gross: rupees(divRoundHalfUp(numerator, BigInt(daysInMonth))), pending: false as const };
}

export function collectionTiming(earningMonth: string, collectedOn: string | null) {
  if (!collectedOn) {
    return { earningMonth, collectedOn: null, collectionQuarter: null as string | null };
  }
  const month = Number(collectedOn.slice(5, 7));
  const year = collectedOn.slice(0, 4);
  const code = month <= 3 ? "JFM" : month <= 6 ? "AMJ" : month <= 9 ? "JAS" : "OND";
  return { earningMonth, collectedOn, collectionQuarter: `${year}-${code}` };
}

export function allocateInstallment(input: {
  amount: number;
  eligibleNet: number;
  shares: { userId: string; sharePercent: number }[];
  already: { userId: string; amount: number }[];
  idempotencyKey: string;
  seenKeys: string[];
}) {
  if (input.seenKeys.includes(input.idempotencyKey)) {
    return { accepted: false as const, reason: "duplicate" as const, allocations: [] };
  }
  const amount = paise(input.amount);
  const cap = paise(input.eligibleNet);
  const alreadyTotal = input.already.reduce((sum, row) => sum + paise(row.amount), 0n);
  if (amount <= 0n || alreadyTotal + amount > cap) {
    return { accepted: false as const, reason: "overcollection" as const, allocations: [] };
  }
  const weights = input.shares.map((share) => paise(share.sharePercent));
  const parts = allocatePaise(amount, weights);
  const ceilings = allocatePaise(cap, weights);
  const prior = new Map(input.already.map((row) => [row.userId, paise(row.amount)]));
  const allocations = input.shares.map((share, index) => {
    const next = (prior.get(share.userId) ?? 0n) + parts[index]!;
    return {
      userId: share.userId,
      amount: rupees(parts[index]!),
      next: rupees(next),
      ceiling: ceilings[index]!,
    };
  });
  if (allocations.some((row, index) => paise(row.next) > ceilings[index]!)) {
    return { accepted: false as const, reason: "overcollection" as const, allocations: [] };
  }
  return { accepted: true as const, reason: "ok" as const, allocations };
}

export function planAdjustment(input: {
  sourceId: string;
  amount: number;
  reason: string;
  actorId: string;
  at: string;
}) {
  if (
    !input.sourceId ||
    !input.actorId ||
    !input.at ||
    input.reason.trim().length === 0 ||
    !Number.isFinite(input.amount) ||
    input.amount === 0
  ) {
    return { ok: false as const, reason: "incomplete" as const };
  }
  return {
    ok: true as const,
    entry: {
      ...input,
      reason: input.reason.trim(),
      status: "pending_approval" as const,
      rewritesHistory: false,
      deductsSalary: false,
    },
  };
}
