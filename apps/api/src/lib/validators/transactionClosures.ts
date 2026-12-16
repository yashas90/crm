import { z } from "zod";

export const invoiceStatusSchema = z.enum(["not_raised", "raised", "collected"]);

const addressSchema = z.object({
  country: z.string().default(""),
  state: z.string().default(""),
  city: z.string().default(""),
  address: z.string().default(""),
  zip: z.string().default(""),
});

const optionalText = z.preprocess(
  (value) => (value == null ? undefined : value),
  z.string().default(""),
);

const shareUserId = z.preprocess((value) => {
  if (value == null || value === "") return null;
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed)
    ? trimmed
    : null;
}, z.string().nullable());

export const tcfFormSchema = z.object({
  submissionKey: optionalText,
  segment: optionalText,
  channel: optionalText,
  currency: optionalText,
  coolOffEndDate: optionalText,
  productName: optionalText,
  projectId: optionalText,
  bookingId: optionalText,
  bookingDate: optionalText,
  bookingOwnerUserId: optionalText,
  bookingOwnerName: optionalText,
  developerName: optionalText,
  dealClosureDate: optionalText,
  clientAccess: z.boolean().default(false),
  initialPaymentVerified: z.boolean().default(false),
  property: z
    .object({
      property: z.string().default(""),
      projectAreaNumber: z.string().default(""),
      sizeSqm: z.string().default(""),
      actualSize: z.string().default(""),
      towerUnit: z.string().default(""),
      paymentPlan: z.string().default(""),
      parkings: z.string().default(""),
      floorNo: z.string().default(""),
      bspPerSft: z.string().default(""),
      espPerSft: z.string().default(""),
      purpose: z.string().default(""),
      grossValue: z.string().default(""),
      totalConsideration: z.string().default(""),
    })
    .default({}),
  charges: z
    .array(
      z.object({
        type: z.string().default(""),
        amount: z.string().default(""),
        unit: z.string().default(""),
        included: z.boolean().default(false),
        total: z.string().default(""),
      }),
    )
    .default([]),
  client: z
    .object({
      crmLeadId: z.string().default(""),
      code: z.string().default(""),
      mobile: z.string().default(""),
      primaryApplicant: z.string().default(""),
      clientType: z.string().default("Applicant"),
      email: z.string().default(""),
      pan: z.string().default(""),
      dateOfBirth: z.string().default(""),
      alternateEmail: z.string().default(""),
      alternateMobile: z.string().default(""),
      homeLoanRequired: z.boolean().default(false),
      leadSource: z.string().default(""),
      googleReviewLink: z.string().default(""),
      sameAsPermanent: z.boolean().default(false),
      permanent: addressSchema.default({}),
      correspondence: addressSchema.default({}),
    })
    .default({}),
  coApplicants: z
    .array(
      z.object({
        name: z.string().default(""),
        mobile: z.string().default(""),
        email: z.string().default(""),
      }),
    )
    .default([]),
  payment: z
    .object({
      bookingAmount: z.string().default(""),
      chequeDetails: z.string().default(""),
      bankName: z.string().default(""),
      chequeBanked: z.boolean().default(false),
      bankingDate: z.string().default(""),
      commissionSlabNotes: z.string().default(""),
      baseCommission: z.string().default(""),
      hstNotes: z.string().default(""),
      taxAmount: z.string().default(""),
      sspNotes: z.string().default(""),
      sspAdjustment: z.string().default(""),
      loyaltyNotes: z.string().default(""),
      loyaltyDiscount: z.string().default(""),
      discountNote: z.boolean().default(false),
      miscNotes: z.string().default(""),
      miscAdjustment: z.string().default(""),
      specialRemarks: z.string().default(""),
      netRevenue: optionalText,
      taxPercent: optionalText,
      developerCommissionPercent: optionalText,
      managementShare: optionalText,
      developerCollected: z.boolean().default(false),
      developerDisbursed: z.boolean().default(false),
      convertible: z.boolean().default(false),
      invoiceStatus: z.preprocess(
        (value) =>
          value === "raised" || value === "collected" || value === "not_raised" ? value : undefined,
        invoiceStatusSchema.default("not_raised"),
      ),
    })
    .default({}),
  shares: z
    .array(
      z.object({
        userId: shareUserId.optional(),
        employeeName: optionalText,
        sharePercent: z.union([z.string(), z.number()]).default(""),
      }),
    )
    .default([]),
  documents: z
    .array(
      z.object({
        category: optionalText,
        documentType: optionalText,
        fileName: optionalText,
        storageKey: optionalText,
        contentType: optionalText,
      }),
    )
    .default([]),
  flags: z.record(z.boolean()).default({}),
});

export type TcfFormInput = z.infer<typeof tcfFormSchema>;

function stripNulls(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripNulls);
  if (!value || typeof value !== "object") return value;
  const out: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (child === null) continue;
    out[key] = stripNulls(child);
  }
  return out;
}

/** Empty text is unset. Grouping commas are ignored. Anything else must be a nonnegative amount. */
export function parseOptionalMoney(value: string): string | null {
  const trimmed = value.trim().replace(/,/g, "");
  if (!trimmed) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return "invalid";
  return Number(trimmed).toFixed(2);
}

/** Empty is unset. A commission percent is from 0 through 100. */
export function parseOptionalPercent(value: string): string | null {
  const trimmed = value.trim().replace(/,/g, "").replace(/%$/, "");
  if (!trimmed) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return "invalid";
  const amount = Number(trimmed);
  if (amount > 100) return "invalid";
  return amount.toFixed(2);
}

export function readTcfForm(value: unknown): TcfFormInput {
  const stripped = stripNulls(value);
  const raw =
    stripped && typeof stripped === "object"
      ? (stripped as Record<string, unknown>)
      : ({} as Record<string, unknown>);
  const client =
    raw.client && typeof raw.client === "object"
      ? (raw.client as Record<string, unknown>)
      : ({} as Record<string, unknown>);
  return tcfFormSchema.parse({
    ...raw,
    property: raw.property ?? {},
    client: {
      ...client,
      permanent: client.permanent ?? {},
      correspondence: client.correspondence ?? {},
    },
    payment: raw.payment ?? {},
    charges: raw.charges ?? [],
    coApplicants: raw.coApplicants ?? [],
    shares: raw.shares ?? [],
    documents: raw.documents ?? [],
    flags: raw.flags ?? {},
  });
}

export const listTcfQuerySchema = z.object({
  status: z.enum(["draft", "pending_approval", "approved", "rejected"]).optional(),
  search: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export const rejectTcfSchema = z.object({
  reason: z.string().trim().min(1).max(1000),
});

export const invoicePatchSchema = z.object({
  invoiceStatus: invoiceStatusSchema,
});

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const incentiveProfileSchema = z.object({
  userId: z.string().uuid(),
  band: z.enum(["NE", "N0", "N1", "N2", "N3"]).nullable().optional(),
  designation: z.string().trim().max(120).nullable().optional(),
  monthlyBasic: z.coerce.number().min(0).optional(),
  effectiveFrom: day.optional(),
});

export const collectionSchema = z.object({
  amountRs: z.coerce.number().positive(),
  collectedOn: day,
  idempotencyKey: z.string().trim().min(1).max(128),
});

export const teamPeriodSchema = z.object({
  userId: z.string().uuid(),
  leaderUserId: z.string().uuid(),
  effectiveFrom: day,
});

export const adjustmentSchema = z.object({
  sourceTable: z.enum(["transaction_closures", "commission_collections", "incentive_approvals"]),
  sourceId: z.string().uuid(),
  amountRs: z.coerce.number().refine((value) => Number.isFinite(value) && value !== 0),
  reason: z.string().trim().min(1).max(2000),
  idempotencyKey: z.string().trim().min(1).max(128),
});

export const appraisalCreditSchema = z.object({
  bookingId: z.string().uuid(),
  quarterKey: z.string().regex(/^\d{4}-(JFM|AMJ|JAS|OND)$/),
});

export const disburseSchema = z.object({
  userId: z.string().uuid(),
  quarter: z.string().regex(/^\d{4}-(JFM|AMJ|JAS|OND)$/),
});

export const quarterQuerySchema = z.object({
  quarter: z
    .string()
    .regex(/^\d{4}-(JFM|AMJ|JAS|OND)$/)
    .optional(),
});

export function submitErrors(form: TcfFormInput): string[] {
  const errors: string[] = [];
  const required: [string, string][] = [
    [form.segment, "Segment"],
    [form.channel, "Channel"],
    [form.currency, "Currency"],
    [form.productName, "Product name"],
    [form.dealClosureDate, "Deal closure date"],
    [form.coolOffEndDate, "Cool off end date"],
    [form.property.property, "Property"],
    [form.property.sizeSqm, "Size (SQM)"],
    [form.property.towerUnit, "Tower / unit number"],
    [form.property.floorNo, "Floor number"],
    [form.property.purpose, "Purpose of purchase"],
    [form.client.primaryApplicant, "Primary applicant"],
    [form.client.mobile, "Client mobile"],
    [form.client.email, "Client email"],
    [form.client.permanent.address, "Permanent address"],
    [form.payment.bookingAmount, "Booking amount"],
    [form.payment.chequeDetails, "Booking cheque / RTGS details"],
    [form.payment.bankName, "Bank name"],
    [form.payment.bankingDate, "Banking date"],
    [form.payment.netRevenue, "Net revenue"],
  ];
  for (const [value, label] of required) {
    if (!value.trim()) errors.push(`${label} is required`);
  }
  const net = parseOptionalMoney(form.payment.netRevenue);
  if (form.payment.netRevenue.trim() && net === "invalid") {
    errors.push("Net revenue must be a zero or positive number");
  }
  const commission = parseOptionalMoney(form.payment.baseCommission);
  if (form.payment.baseCommission.trim() && commission === "invalid") {
    errors.push("Developer commission must be a zero or positive number");
  }
  const percent = parseOptionalPercent(form.payment.developerCommissionPercent);
  if (form.payment.developerCommissionPercent.trim() && percent === "invalid") {
    errors.push("Developer commission percent must be from 0 to 100");
  }
  if (form.documents.some((document) => document.fileName.trim() && !document.storageKey.trim())) {
    errors.push("Upload each document before submitting");
  }
  const shares = form.shares.filter((share) => share.employeeName.trim());
  const total = shares.reduce((sum, share) => sum + Number(share.sharePercent || 0), 0);
  if (total > 100.001) errors.push("Share percentages cannot exceed 100");
  return errors;
}
