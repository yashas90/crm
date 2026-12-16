import { formatINR } from "@propninja/types/money";

export const TCF_SEGMENTS = ["Primary"] as const;
export const TCF_CHANNELS = ["Direct"] as const;
export const TCF_CURRENCIES = ["INR"] as const;
export const INVOICE_STATUSES = ["not_raised", "raised", "collected"] as const;
export const QUARTER_CODES = ["JFM", "AMJ", "JAS", "OND"] as const;

export const DESIGNATIONS = [
  "Senior Sales Manager",
  "Sales Manager",
  "Associate Sales Manager",
  "Senior Investment Manager",
  "Investment Manager",
  "Associate Investment Manager",
  "Senior Portfolio Manager",
  "Portfolio Manager",
  "Associate Portfolio Manager",
  "Senior Real Estate Consultant",
  "Real Estate Consultant",
  "Associate Real Estate Consultant",
] as const;

export const INCENTIVE_BANDS = ["NE", "N0", "N1", "N2", "N3"] as const;

export const TCF_FLAGS = [
  "PMR / application form not received",
  "Document sent to developer with payment proof",
  "Documents received with payment proof",
  "OCR 1",
  "OCR 2",
  "OCR 1 receipt",
  "OCR 2 complete",
  "OCR 3 receipt",
  "OCR receipts",
  "OCR complete",
  "Initial booking amount receipt",
  "Initial booking amount paid",
  "Mortgage",
  "BBA / MOU executed",
  "BBA / MOU pending with developer",
  "BBA pending with client",
  "Demand letter pending",
  "Demand letter sent",
  "PDA pending",
  "TPT pending with developer",
  "TPT pending with client",
  "TPT executed",
  "Eligible for full billing",
  "Eligible for partial billing",
  "OCR payment exceeded due date",
  "Self funding FDC not required",
  "Self funding FDC approved",
  "Self funding FDC not received",
  "SDR payment",
  "Registration",
  "Loan not eligible",
  "Loan document collected",
  "Self funding",
  "Third party loan",
  "Third party builder disbursed",
  "Third party builder sanctioned",
  "Third party sanctioned",
  "Deferred loan",
  "Loan disbursed",
  "Base slab collected",
  "Base slab invoiced",
  "Fully collected",
  "Fully invoiced",
  "Initial booking amount reconciled (DPO)",
  "Initial payment verified (DPO)",
  "Partially collected",
  "Partially invoiced",
] as const;

export type AddressFields = {
  country: string;
  state: string;
  city: string;
  address: string;
  zip: string;
};

export type TcfShare = {
  userId?: string | null;
  employeeName: string;
  sharePercent: string;
};

export type TcfForm = {
  submissionKey: string;
  segment: string;
  channel: string;
  currency: string;
  coolOffEndDate: string;
  productName: string;
  /** Selected project. Empty when the saved name does not match a project. */
  projectId: string;
  bookingId: string;
  bookingDate: string;
  bookingOwnerUserId: string;
  bookingOwnerName: string;
  developerName: string;
  dealClosureDate: string;
  clientAccess: boolean;
  initialPaymentVerified: boolean;
  property: {
    property: string;
    projectAreaNumber: string;
    sizeSqm: string;
    actualSize: string;
    towerUnit: string;
    paymentPlan: string;
    parkings: string;
    floorNo: string;
    bspPerSft: string;
    espPerSft: string;
    purpose: string;
    grossValue: string;
    totalConsideration: string;
  };
  charges: { type: string; amount: string; unit: string; included: boolean; total: string }[];
  client: {
    crmLeadId: string;
    code: string;
    mobile: string;
    primaryApplicant: string;
    clientType: string;
    email: string;
    pan: string;
    dateOfBirth: string;
    alternateEmail: string;
    alternateMobile: string;
    homeLoanRequired: boolean;
    leadSource: string;
    googleReviewLink: string;
    sameAsPermanent: boolean;
    permanent: AddressFields;
    correspondence: AddressFields;
  };
  coApplicants: { name: string; mobile: string; email: string }[];
  payment: {
    bookingAmount: string;
    chequeDetails: string;
    bankName: string;
    chequeBanked: boolean;
    bankingDate: string;
    commissionSlabNotes: string;
    baseCommission: string;
    hstNotes: string;
    taxAmount: string;
    sspNotes: string;
    sspAdjustment: string;
    loyaltyNotes: string;
    loyaltyDiscount: string;
    discountNote: boolean;
    miscNotes: string;
    miscAdjustment: string;
    specialRemarks: string;
    netRevenue: string;
    taxPercent: string;
    developerCommissionPercent: string;
    managementShare: string;
    developerCollected: boolean;
    developerDisbursed: boolean;
    convertible: boolean;
    invoiceStatus: (typeof INVOICE_STATUSES)[number];
  };
  shares: TcfShare[];
  documents: {
    category: string;
    documentType: string;
    fileName: string;
    storageKey: string;
    contentType: string;
  }[];
  flags: Record<string, boolean>;
};

const blankAddress = (): AddressFields => ({
  country: "India",
  state: "",
  city: "",
  address: "",
  zip: "",
});

export function emptyTcfForm(): TcfForm {
  return {
    submissionKey: "",
    segment: "Primary",
    channel: "Direct",
    currency: "INR",
    coolOffEndDate: "",
    productName: "",
    projectId: "",
    bookingId: "",
    bookingDate: "",
    bookingOwnerUserId: "",
    bookingOwnerName: "",
    developerName: "",
    dealClosureDate: "",
    clientAccess: false,
    initialPaymentVerified: false,
    property: {
      property: "",
      projectAreaNumber: "",
      sizeSqm: "",
      actualSize: "",
      towerUnit: "",
      paymentPlan: "",
      parkings: "",
      floorNo: "",
      bspPerSft: "",
      espPerSft: "",
      purpose: "",
      grossValue: "",
      totalConsideration: "",
    },
    charges: [],
    client: {
      crmLeadId: "",
      code: "",
      mobile: "",
      primaryApplicant: "",
      clientType: "Applicant",
      email: "",
      pan: "",
      dateOfBirth: "",
      alternateEmail: "",
      alternateMobile: "",
      homeLoanRequired: false,
      leadSource: "",
      googleReviewLink: "",
      sameAsPermanent: false,
      permanent: blankAddress(),
      correspondence: blankAddress(),
    },
    coApplicants: [],
    payment: {
      bookingAmount: "",
      chequeDetails: "",
      bankName: "",
      chequeBanked: false,
      bankingDate: "",
      commissionSlabNotes: "",
      baseCommission: "",
      hstNotes: "",
      taxAmount: "",
      sspNotes: "",
      sspAdjustment: "",
      loyaltyNotes: "",
      loyaltyDiscount: "",
      discountNote: false,
      miscNotes: "",
      miscAdjustment: "",
      specialRemarks: "",
      netRevenue: "",
      taxPercent: "",
      developerCommissionPercent: "",
      managementShare: "",
      developerCollected: false,
      developerDisbursed: false,
      convertible: false,
      invoiceStatus: "not_raised",
    },
    shares: [],
    documents: [],
    flags: {},
  };
}

export function asTcfForm(value: unknown): TcfForm {
  const base = emptyTcfForm();
  if (!value || typeof value !== "object") return base;
  const raw = value as Partial<TcfForm>;
  return {
    ...base,
    ...raw,
    projectId: typeof raw.projectId === "string" ? raw.projectId : "",
    property: { ...base.property, ...raw.property },
    client: {
      ...base.client,
      ...raw.client,
      permanent: { ...base.client.permanent, ...raw.client?.permanent },
      correspondence: { ...base.client.correspondence, ...raw.client?.correspondence },
    },
    payment: { ...base.payment, ...raw.payment },
    charges: raw.charges ?? [],
    coApplicants: raw.coApplicants ?? [],
    shares: (raw.shares ?? []).map((share) => ({
      userId: share.userId,
      employeeName: share.employeeName,
      sharePercent: String(share.sharePercent ?? ""),
    })),
    documents: (raw.documents ?? []).map((document) => ({
      category: document.category || "booking",
      documentType: document.documentType ?? "",
      fileName: document.fileName ?? "",
      storageKey: document.storageKey ?? "",
      contentType: document.contentType ?? "",
    })),
    flags: raw.flags ?? {},
  };
}

export type TcfProjectOption = { id: string; name: string };

function sameProjectName(left: string, right: string) {
  return left.trim().toLowerCase() === right.trim().toLowerCase();
}

/** Map a saved product name / project id onto a current project when one matches. */
export function resolveTcfProduct(
  form: Pick<TcfForm, "productName" | "projectId">,
  projects: TcfProjectOption[],
): { productName: string; projectId: string } {
  const byId = form.projectId
    ? projects.find((project) => project.id === form.projectId)
    : undefined;
  if (byId) return { productName: byId.name, projectId: byId.id };

  const byName = form.productName.trim()
    ? projects.find((project) => sameProjectName(project.name, form.productName))
    : undefined;
  if (byName) return { productName: byName.name, projectId: byName.id };

  return { productName: form.productName, projectId: form.projectId };
}

/** Select value for a stored product that is not in the project list. */
export const UNMATCHED_PRODUCT_VALUE = "__unmatched_product__";

export function tcfProductSelectValue(
  form: Pick<TcfForm, "productName" | "projectId">,
  projects: TcfProjectOption[],
  projectsReady: boolean,
) {
  if (!projectsReady) {
    if (form.projectId) return form.projectId;
    if (form.productName.trim()) return UNMATCHED_PRODUCT_VALUE;
    return "";
  }
  const resolved = resolveTcfProduct(form, projects);
  if (resolved.projectId && projects.some((project) => project.id === resolved.projectId)) {
    return resolved.projectId;
  }
  if (form.productName.trim() || form.projectId) return UNMATCHED_PRODUCT_VALUE;
  return "";
}

export function currentQuarterKey(now = new Date()) {
  const month = now.getMonth();
  const code = month < 3 ? "JFM" : month < 6 ? "AMJ" : month < 9 ? "JAS" : "OND";
  return `${now.getFullYear()}-${code}`;
}

function optionalMoney(value: string) {
  const trimmed = value.trim().replace(/,/g, "");
  if (!trimmed) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return "invalid";
  return Number(trimmed).toFixed(2);
}

function optionalPercent(value: string) {
  const trimmed = value.trim().replace(/,/g, "").replace(/%$/, "");
  if (!trimmed) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return "invalid";
  if (Number(trimmed) > 100) return "invalid";
  return Number(trimmed).toFixed(2);
}

/** Sale value times the developer percent. This is gross commission, not net revenue. */
export function grossDeveloperCommission(saleValue: string, percent: string) {
  const sale = optionalMoney(saleValue);
  const rate = optionalPercent(percent);
  if (!sale || sale === "invalid" || !rate || rate === "invalid") return null;
  const salePaise = Math.round(Number(sale) * 100);
  const hundredths = Math.round(Number(rate) * 100);
  const amountPaise = Math.round((salePaise * hundredths) / 10000);
  return (amountPaise / 100).toFixed(2);
}

/** Same required fields the API enforces before a closure can be submitted. */
export function closureSubmitErrors(form: TcfForm) {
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
  if (form.payment.netRevenue.trim() && optionalMoney(form.payment.netRevenue) === "invalid") {
    errors.push("Net revenue must be a zero or positive number");
  }
  if (
    form.payment.baseCommission.trim() &&
    optionalMoney(form.payment.baseCommission) === "invalid"
  ) {
    errors.push("Developer commission must be a zero or positive number");
  }
  if (
    form.payment.developerCommissionPercent.trim() &&
    optionalPercent(form.payment.developerCommissionPercent) === "invalid"
  ) {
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

export const TCF_REFRESH_QUERY_KEYS = [
  ["transaction-closures"],
  ["dashboard", "admin-overview"],
  ["reports"],
  ["incentive-me"],
  ["incentive-team"],
  ["incentive-disbursements"],
  ["appraisal"],
  ["sales-bookings"],
  ["sales-workspace"],
  ["bookings"],
] as const;

export function inr(value: number | string | null | undefined) {
  return formatINR(value);
}
