/**
 * Incentive slabs (team-size bands, not authorization roles). D-P9-FIN-01..13.
 *
 * eligibilityTarget = salary basis * multiplier
 * Incentive is zero unless achieved net revenue is strictly above that target.
 * Once eligible, the base slab applies to the whole target (retroactive) and the
 * excess slab applies only to the amount above the target.
 *
 * A month that mixes regular and convertible net revenue is not calculated.
 * That split is not approved. A pure convertible month uses the base slab on
 * both the target and the excess, and still uses the same eligibility target.
 *
 * N2 and N3 use combined team gross salary, including the leader.
 * N1 individual incentive uses unshared self business only.
 * The N1 mentor bonus is 10% of eligible members' base-slab incentives, and
 * only when that team is strictly above 6x combined gross excluding the N1.
 * Collection treatment and the ESOP split for that bonus are not approved, so
 * the bonus is recorded and is not added to cash, ESOP, or due.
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
  convertible: boolean;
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
  /** Set when regular and convertible revenue are both present. Payable stays zero. */
  unresolved: "mixed_revenue" | null;
};

/**
 * Zero at or below the target. Above it, base = target * base slab and
 * excess = (achieved - target) * excess slab. Pure convertible revenue uses
 * the base slab for both parts. Mixed revenue is left unresolved.
 */
export function slabIncentive(input: {
  achievedNr: number;
  monthlyBasic: number;
  multiplier: number;
  tillRate: number;
  aboveRate: number;
  convertibleNr?: number;
}): SlabIncentive {
  const eligibilityTarget = MONEY(Math.max(0, input.monthlyBasic) * input.multiplier);
  const achievedNr = Math.max(0, input.achievedNr);
  const convertibleNr = Math.min(Math.max(0, input.convertibleNr ?? 0), achievedNr);
  const standardNr = MONEY(achievedNr - convertibleNr);
  const empty = {
    eligibilityTarget,
    incentive: 0,
    tillIncentive: 0,
    aboveIncentive: 0,
    tillRate: input.tillRate,
    aboveRate: input.aboveRate,
  };
  if (standardNr > 0 && convertibleNr > 0) {
    return { ...empty, unresolved: "mixed_revenue" };
  }
  if (achievedNr <= eligibilityTarget) {
    return { ...empty, unresolved: null };
  }
  const excessRate = convertibleNr > 0 ? input.tillRate : input.aboveRate;
  const tillIncentive = MONEY(eligibilityTarget * input.tillRate);
  const aboveIncentive = MONEY((achievedNr - eligibilityTarget) * excessRate);
  return {
    eligibilityTarget,
    incentive: MONEY(tillIncentive + aboveIncentive),
    tillIncentive: convertibleNr > 0 ? MONEY(tillIncentive + aboveIncentive) : tillIncentive,
    aboveIncentive: convertibleNr > 0 ? 0 : aboveIncentive,
    tillRate: input.tillRate,
    aboveRate: input.aboveRate,
    unresolved: null,
  };
}

export function collectionFraction(deal: IncentiveDeal) {
  if (deal.collectedFraction != null && Number.isFinite(deal.collectedFraction)) {
    return Math.min(1, Math.max(0, deal.collectedFraction));
  }
  return deal.invoiceStatus === "collected" ? 1 : 0;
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
  const amount = MONEY(Math.max(0, incentive));
  const esop = MONEY(amount * ESOP_RATE);
  const cash = MONEY(amount - esop);
  return { esop, cash };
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
  mentorBonusStatus:
    | "not_applicable"
    | "below_threshold"
    | "calculated_collection_pending"
    | "pending_mixed_revenue";
  teamGrossSalary: number | null;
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
  }[];
};

export function summarizeAgentIncentive(input: {
  agentId: string;
  band: IncentiveBand | null;
  monthlyBasic: number;
  deals: IncentiveDeal[];
  team?: { userId: string; monthlyBasic: number; deals: IncentiveDeal[] }[];
  disbursedAmount?: number;
}): AgentPayout {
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
  let mentorMixed = false;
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
    if (base.unresolved) mentorMixed = true;
    else memberBase += base.tillIncentive;
  }

  const teamSalaryExcludingLeader = MONEY(
    members.reduce((sum, member) => sum + Math.max(0, member.monthlyBasic), 0),
  );
  const teamGross = MONEY(Math.max(0, input.monthlyBasic) + teamSalaryExcludingLeader);
  let n1TeamKicker = 0;
  let mentorBonusStatus: AgentPayout["mentorBonusStatus"] = "not_applicable";
  if (input.band === "N1") {
    const gate = MONEY(teamSalaryExcludingLeader * N1_TEAM_MEMBER_MULTIPLE);
    if (confirmTeam <= gate) mentorBonusStatus = "below_threshold";
    else if (mentorMixed) mentorBonusStatus = "pending_mixed_revenue";
    else {
      n1TeamKicker = MONEY(memberBase * N1_TEAM_KICKER_RATE);
      mentorBonusStatus = "calculated_collection_pending";
    }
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

  const mixedRevenuePending = Boolean(countedCalc.unresolved || earnedCalc.unresolved);
  const earned = mixedRevenuePending ? 0 : MONEY(earnedCalc.incentive);
  const countedIncentive = mixedRevenuePending ? 0 : MONEY(countedCalc.incentive);
  const provisional = MONEY(Math.max(0, countedIncentive - earned));
  const grossIncentive = earned;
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
    mixedRevenuePending,
    collectionEligible: earned,
    pendingCollection: provisional,
    eligibilityTarget: countedCalc.eligibilityTarget,
    tillRate: rates.tillRate,
    aboveRate: rates.aboveRate,
    tillIncentive: mixedRevenuePending ? 0 : earnedCalc.tillIncentive,
    aboveIncentive: mixedRevenuePending ? 0 : earnedCalc.aboveIncentive,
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
    })),
  };
}
