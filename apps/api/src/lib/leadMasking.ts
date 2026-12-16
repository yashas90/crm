import type { AuthUser } from "../middleware/auth.js";

type LeadContact = {
  phone?: string | null;
  secondaryPhone?: string | null;
  email?: string | null;
  assignedTo?: string | null;
};

/** True when a phone looks like a privacy-masked display value (e.g. 98XXXXX210). */
export function isMaskedPhoneDisplay(phone: string): boolean {
  return /x/i.test(phone.trim());
}

/** Return the stored number when the client could only submit its masked display. */
export function phoneMatchingMaskedDisplay(
  submitted: string,
  phones: Array<string | null | undefined>,
): string | null {
  const display = submitted.trim();
  if (!isMaskedPhoneDisplay(display)) return null;
  for (const phone of phones) {
    if (phone && maskPhone(phone) === display) return phone;
  }
  return null;
}

/** Mask Indian-style phone: 9876543210 → 98XXXXX210 */
export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length <= 5) return "XXXXX";
  const head = digits.slice(0, 2);
  const tail = digits.slice(-3);
  const maskedLen = Math.max(0, digits.length - 5);
  return `${head}${"X".repeat(maskedLen)}${tail}`;
}

/** Mask email: rahul@gmail.com → r***@gmail.com */
export function maskEmail(email: string): string {
  const at = email.indexOf("@");
  if (at <= 0) return "***";
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  const visible = local.slice(0, 1);
  return `${visible}***@${domain}`;
}

/**
 * Display masking: admins see full contact. Agents see a masked phone and dial through
 * GET /leads/:id/dial-phone. Managers receive no customer contact.
 */
export function shouldMaskLeadContact(user: AuthUser, _lead?: LeadContact): boolean {
  return user.role !== "admin";
}

/** True when the viewer may download/export unmasked phone numbers (admin only). */
export function canDownloadLeadPhones(user: AuthUser): boolean {
  return user.role === "admin";
}

/** Hide phone-like runs when a note is shown to a manager. Stored text is unchanged. */
export function redactPhoneNumbersInText(value: string): string {
  return value.replace(/(?:\+?\d[\d\s-]{8,}\d)/g, "[contact hidden]");
}

export function maskLeadContactFields<T extends LeadContact>(user: AuthUser, lead: T): T {
  if (user.role === "manager") {
    const hidden = {
      ...lead,
      phone: null,
      secondaryPhone: null,
      email: null,
    };
    const notes = (hidden as unknown as { notes?: unknown }).notes;
    if (typeof notes === "string") {
      (hidden as unknown as { notes?: string }).notes = redactPhoneNumbersInText(notes);
    }
    const activities = (hidden as unknown as { activities?: unknown }).activities;
    if (Array.isArray(activities)) {
      (hidden as unknown as { activities: unknown }).activities = redactManagerCustomerView(
        user,
        activities,
      );
    }
    return hidden;
  }
  if (!shouldMaskLeadContact(user, lead)) return lead;
  return {
    ...lead,
    phone: lead.phone ? maskPhone(lead.phone) : lead.phone,
    secondaryPhone: lead.secondaryPhone ? maskPhone(lead.secondaryPhone) : lead.secondaryPhone,
    email: lead.email ? maskEmail(lead.email) : lead.email,
  };
}

export function maskLeadList<T extends LeadContact>(user: AuthUser, leads: T[]): T[] {
  return leads.map((lead) => maskLeadContactFields(user, lead));
}

const CUSTOMER_CONTACT_KEYS = new Set([
  "phone",
  "secondaryphone",
  "phonenumber",
  "clientmobile",
  "mobile",
  "email",
  "customeremail",
  "whatsapp",
  "whatsappurl",
  "customerwhatsappurl",
  "destination",
  "destinationdigits",
  "phonekey",
  "alternatemobile",
  "alternateemail",
  "secondarymobile",
  "secondaryemail",
]);

const NOTE_KEYS = new Set([
  "note",
  "notes",
  "message",
  "body",
  "outcomenote",
  "agentnotes",
  "description",
]);

function contactKey(key: string) {
  return key.toLowerCase().replace(/_/g, "");
}

/** Presentation-only. Stored notes and rows are left unchanged. */
export function redactManagerCustomerView<T>(user: { role: string }, value: T): T {
  if (user.role !== "manager") return value;
  return walkManagerContact(value, undefined) as T;
}

function isBarePhone(value: string) {
  const digits = value.replace(/\D/g, "");
  return digits.length >= 10 && digits.length <= 15 && value.replace(/[\d\s+()-]/g, "") === "";
}

function walkManagerContact(value: unknown, key: string | undefined): unknown {
  if (key && CUSTOMER_CONTACT_KEYS.has(contactKey(key))) return null;
  if (typeof value === "string" && key && contactKey(key) === "name" && isBarePhone(value)) {
    return "Unnamed lead";
  }
  if (typeof value === "string") {
    if (key && NOTE_KEYS.has(contactKey(key))) return redactPhoneNumbersInText(value);
    if (/wa\.me\/\d|api\.whatsapp\.com\/send\?phone=\d/i.test(value)) {
      return value
        .replace(/https?:\/\/wa\.me\/\d+/gi, "[contact hidden]")
        .replace(/https?:\/\/api\.whatsapp\.com\/send\?phone=\d+/gi, "[contact hidden]");
    }
    return value;
  }
  if (Array.isArray(value)) return value.map((item) => walkManagerContact(item, undefined));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [childKey, child] of Object.entries(value as Record<string, unknown>)) {
      out[childKey] = walkManagerContact(child, childKey);
    }
    return out;
  }
  return value;
}

/** Mask dialed numbers for everyone except admins. */
export function maskCallPhoneFields<
  T extends { phoneNumber?: string | null; lead?: { phone?: string | null } | null },
>(user: AuthUser, call: T): T {
  if (user.role === "admin") return call;
  if (user.role === "manager") {
    return {
      ...call,
      phoneNumber: null,
      lead: call.lead ? { ...call.lead, phone: null } : call.lead,
    };
  }
  return {
    ...call,
    phoneNumber: call.phoneNumber ? maskPhone(call.phoneNumber) : call.phoneNumber,
    lead: call.lead
      ? {
          ...call.lead,
          phone: call.lead.phone ? maskPhone(call.lead.phone) : call.lead.phone,
        }
      : call.lead,
  };
}

/** Drop contact fields that look like masked display values so edits cannot corrupt PII. */
export function stripMaskedContactUpdates<T extends LeadContact>(payload: T): T {
  const next = { ...payload };
  if (typeof next.phone === "string" && /x/i.test(next.phone)) {
    (next as { phone?: string | null }).phone = undefined;
  }
  if (typeof next.secondaryPhone === "string" && /x/i.test(next.secondaryPhone)) {
    (next as { secondaryPhone?: string | null }).secondaryPhone = undefined;
  }
  if (typeof next.email === "string" && next.email.includes("***")) {
    (next as { email?: string | null }).email = undefined;
  }
  return next;
}
