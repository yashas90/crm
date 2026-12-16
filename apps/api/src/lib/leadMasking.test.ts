import { describe, expect, it } from "vitest";
import {
  maskEmail,
  maskLeadContactFields,
  maskPhone,
  phoneMatchingMaskedDisplay,
  redactManagerCustomerView,
  shouldMaskLeadContact,
  stripMaskedContactUpdates,
} from "./leadMasking.js";

const agent = {
  id: "agent-1",
  orgId: "org-1",
  role: "agent" as const,
  email: "a@test.com",
  name: "Agent",
};

const manager = { ...agent, role: "manager" as const };

describe("leadMasking", () => {
  it("masks phone keeping first 2 and last 3 digits", () => {
    expect(maskPhone("9876543210")).toBe("98XXXXX210");
  });

  it("recovers a stored number only from its own masked display", () => {
    expect(phoneMatchingMaskedDisplay("91XXXXXXX922", ["+919800000922", "9800000800"])).toBe(
      "+919800000922",
    );
    expect(phoneMatchingMaskedDisplay("91XXXXXXX922", ["9800000800"])).toBeNull();
    expect(phoneMatchingMaskedDisplay("919800000922", ["+919800000922"])).toBeNull();
  });

  it("masks email local part", () => {
    expect(maskEmail("rahul@gmail.com")).toBe("r***@gmail.com");
  });

  it("masks contact for agents including their own leads", () => {
    const lead = {
      phone: "9876543210",
      email: "rahul@gmail.com",
      assignedTo: agent.id,
    };
    expect(shouldMaskLeadContact(agent, lead)).toBe(true);
    const masked = maskLeadContactFields(agent, lead);
    expect(masked.phone).toBe("98XXXXX210");
    expect(masked.email).toBe("r***@gmail.com");
  });

  it("removes customer contact from manager responses", () => {
    const lead = {
      phone: "9876543210",
      secondaryPhone: "9123456789",
      email: "rahul@gmail.com",
      notes: "Call 9876543210 tomorrow",
      assignedTo: null,
    };
    expect(shouldMaskLeadContact(manager, lead)).toBe(true);
    const hidden = maskLeadContactFields(manager, lead);
    expect(hidden.phone).toBeNull();
    expect(hidden.secondaryPhone).toBeNull();
    expect(hidden.email).toBeNull();
    expect(hidden.notes).toBe("Call [contact hidden] tomorrow");
  });

  it("does not mask for admins", () => {
    const admin = { ...agent, role: "admin" as const };
    const lead = {
      phone: "9876543210",
      email: "rahul@gmail.com",
      assignedTo: null,
    };
    expect(shouldMaskLeadContact(admin, lead)).toBe(false);
    expect(maskLeadContactFields(admin, lead).phone).toBe("9876543210");
  });

  it("strips customer contact from manager activity, visit, and closure payloads", () => {
    const hidden = redactManagerCustomerView(manager, {
      clientMobile: "9876543210",
      customerEmail: "rahul@gmail.com",
      notes: "Call 9876543210 tomorrow",
      form: {
        client: {
          mobile: "9123456789",
          alternateMobile: "9988776655",
          alternateEmail: "a@b.com",
          name: "Kept",
        },
      },
      lead: { phone: "9876543210", email: "rahul@gmail.com" },
      metadata: { customerWhatsappUrl: "https://wa.me/919876543210?text=hi" },
      agent: { phone: "9800000000" },
    });
    expect(hidden.clientMobile).toBeNull();
    expect(hidden.customerEmail).toBeNull();
    expect(hidden.notes).toBe("Call [contact hidden] tomorrow");
    expect(hidden.form.client.mobile).toBeNull();
    expect(hidden.form.client.alternateMobile).toBeNull();
    expect(hidden.form.client.alternateEmail).toBeNull();
    expect(hidden.form.client.name).toBe("Kept");
    expect(hidden.lead.phone).toBeNull();
    expect(hidden.lead.email).toBeNull();
    expect(hidden.metadata.customerWhatsappUrl).toBeNull();
    expect(hidden.agent.phone).toBeNull();
    expect(JSON.stringify(hidden)).not.toContain("9876543210");
    expect(JSON.stringify(hidden)).not.toContain("9123456789");
  });

  it("leaves admin customer contact in place", () => {
    const admin = { ...agent, role: "admin" as const };
    const row = { phone: "9876543210", notes: "Call 9876543210" };
    expect(redactManagerCustomerView(admin, row)).toEqual(row);
  });

  it("strips masked contact fields from update payloads", () => {
    const cleaned = stripMaskedContactUpdates({
      phone: "98XXXXX210",
      secondaryPhone: "91XXXXX000",
      email: "r***@gmail.com",
      assignedTo: "x",
    });
    expect(cleaned.phone).toBeUndefined();
    expect(cleaned.secondaryPhone).toBeUndefined();
    expect(cleaned.email).toBeUndefined();
    expect(cleaned.assignedTo).toBe("x");
  });
});
