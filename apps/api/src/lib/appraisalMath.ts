/**
 * Gold Sheet appraisal, Bangalore sales. This is not the incentive slab.
 * A quarter pays a 10% hike on monthly basic only when the person hits both
 * the minimum sales and the minimum units. A closure counts only when the TCF
 * is admin-approved and the invoice is collected. Contribution is individual:
 * A unit counts only when the closure is that employee's alone (100%).
 * A shared sale is left pending because shared appraisal attribution is not
 * approved. A confirmed booking is not an appraisal sale. Team closures are
 * never added to a leader. The hike is a recommendation and does not change pay.
 * The hike is a recommendation. Payroll is not changed here.
 */

export type AppraisalGrade = "N1" | "N0" | null;

export type AppraisalPolicyRow = {
  designation: string;
  grade: AppraisalGrade;
  minSales: number;
  minUnits: number;
  hikePercent: number;
};

export const APPRAISAL_POLICY: AppraisalPolicyRow[] = [
  { designation: "Senior Sales Manager", grade: "N1", minSales: 7, minUnits: 7, hikePercent: 0.1 },
  { designation: "Sales Manager", grade: "N1", minSales: 6, minUnits: 6, hikePercent: 0.1 },
  {
    designation: "Associate Sales Manager",
    grade: "N1",
    minSales: 6,
    minUnits: 6,
    hikePercent: 0.1,
  },
  {
    designation: "Senior Investment Manager",
    grade: "N0",
    minSales: 6,
    minUnits: 6,
    hikePercent: 0.1,
  },
  { designation: "Investment Manager", grade: "N0", minSales: 5, minUnits: 5, hikePercent: 0.1 },
  {
    designation: "Associate Investment Manager",
    grade: "N0",
    minSales: 5,
    minUnits: 5,
    hikePercent: 0.1,
  },
  {
    designation: "Senior Portfolio Manager",
    grade: "N0",
    minSales: 5,
    minUnits: 5,
    hikePercent: 0.1,
  },
  { designation: "Portfolio Manager", grade: "N0", minSales: 5, minUnits: 5, hikePercent: 0.1 },
  {
    designation: "Associate Portfolio Manager",
    grade: "N0",
    minSales: 5,
    minUnits: 5,
    hikePercent: 0.1,
  },
  {
    designation: "Senior Real Estate Consultant",
    grade: null,
    minSales: 5,
    minUnits: 5,
    hikePercent: 0.1,
  },
  {
    designation: "Real Estate Consultant",
    grade: null,
    minSales: 5,
    minUnits: 5,
    hikePercent: 0.1,
  },
  {
    designation: "Associate Real Estate Consultant",
    grade: null,
    minSales: 5,
    minUnits: 5,
    hikePercent: 0.1,
  },
];

export type AppraisalDeal = {
  agentId: string;
  status: "draft" | "pending_approval" | "approved" | "rejected";
  invoiceStatus: "not_raised" | "raised" | "collected";
  sharePercent: number;
  /** Immutable booking owner. Missing means attribution is not verified. */
  bookingOwnerId?: string | null;
  /** True only after the credit workflow has verified invoice and collection. */
  credited?: boolean;
};

/** Half-open cover: effectiveFrom <= day < effectiveTo. Missing or blank stays pending. */
export function designationCovering(
  periods: { designation: string | null; effectiveFrom: string; effectiveTo: string | null }[],
  day: string,
) {
  const matches = periods.filter(
    (period) =>
      period.effectiveFrom <= day && (period.effectiveTo == null || period.effectiveTo > day),
  );
  if (matches.length !== 1) return null;
  const name = matches[0]?.designation?.trim() ?? "";
  return name.length > 0 ? name : null;
}

export function appraisalEffectiveDate(approvedOn: string) {
  const year = Number(approvedOn.slice(0, 4));
  const month = Number(approvedOn.slice(5, 7));
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  return `${nextYear}-${String(nextMonth).padStart(2, "0")}-01`;
}

export function policyForDesignation(designation: string | null | undefined) {
  const name = designation?.trim().toLowerCase();
  if (!name) return null;
  return APPRAISAL_POLICY.find((row) => row.designation.toLowerCase() === name) ?? null;
}

export function appraisalContribution(deals: AppraisalDeal[], agentId: string) {
  let countedSales = 0;
  let countedUnits = 0;
  let sharedPending = 0;
  for (const deal of deals) {
    if (deal.agentId !== agentId) continue;
    if (!deal.bookingOwnerId || deal.credited !== true) {
      sharedPending += 1;
      continue;
    }
    if (deal.bookingOwnerId !== agentId) continue;
    if (deal.status !== "approved" || deal.invoiceStatus !== "collected") continue;
    countedSales += 1;
    countedUnits += 1;
  }
  return { countedSales, countedUnits, sharedPending };
}

export function appraisalResult(input: {
  agentId: string;
  designation: string | null;
  monthlyBasic: number;
  deals: AppraisalDeal[];
  openingDesignation?: string | null;
}) {
  const policy = policyForDesignation(input.openingDesignation ?? null);
  const contribution = appraisalContribution(input.deals, input.agentId);
  const basic = Math.max(0, input.monthlyBasic);
  if (!policy) {
    return {
      mapped: false,
      grade: null as AppraisalGrade,
      minSales: null as number | null,
      minUnits: null as number | null,
      hikePercent: 0,
      ...contribution,
      eligible: false,
      hikeAmount: 0,
      recommendedBasic: basic,
      payrollChanged: false,
      collectionThreshold: "full_collection" as const,
    };
  }
  const eligible =
    contribution.countedSales >= policy.minSales && contribution.countedUnits >= policy.minUnits;
  const hikeAmount = eligible ? Math.round(basic * policy.hikePercent * 100) / 100 : 0;
  return {
    mapped: true,
    grade: policy.grade,
    minSales: policy.minSales,
    minUnits: policy.minUnits,
    hikePercent: policy.hikePercent,
    ...contribution,
    eligible,
    hikeAmount,
    recommendedBasic: Math.round((basic + hikeAmount) * 100) / 100,
    payrollChanged: false,
    collectionThreshold: "full_collection" as const,
  };
}
