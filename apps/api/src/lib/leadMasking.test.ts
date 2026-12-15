import { describe, expect, it } from "vitest";
import {
  maskEmail,
  maskLeadContactFields,
  maskPhone,
  phoneMatchingMaskedDisplay,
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
