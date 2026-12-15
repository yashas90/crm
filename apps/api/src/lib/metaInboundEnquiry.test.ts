import { describe, expect, it } from "vitest";
import { classifyMetaInboundEnquiry } from "./metaInboundEnquiry.js";

const lead = { id: "lead-1", assignedTo: "agent-a" };
const allocation = {
  recordId: "rec-1",
  contactId: "contact-1",
  agentId: "agent-a",
  agentActive: true,
};

describe("classifyMetaInboundEnquiry", () => {
  it("creates a new customer when the phone is unknown", () => {
    expect(
      classifyMetaInboundEnquiry({
        openLeads: [],
        activeAllocation: null,
        pool: null,
        convertedLead: null,
      }),
    ).toEqual({ kind: "new_customer" });
  });

  it("keeps an existing sales lead and its executive", () => {
    expect(
      classifyMetaInboundEnquiry({
        openLeads: [lead],
        activeAllocation: null,
        pool: null,
        convertedLead: null,
      }),
    ).toEqual({ kind: "existing_lead", leadId: "lead-1" });
  });

  it("converts an allocated Data Centre contact to that executive", () => {
    expect(
      classifyMetaInboundEnquiry({
        openLeads: [],
        activeAllocation: allocation,
        pool: { contactId: "contact-1", status: "assigned" },
        convertedLead: null,
      }),
    ).toEqual({
      kind: "convert_allocated",
      recordId: "rec-1",
      contactId: "contact-1",
      agentId: "agent-a",
    });
  });

  it("converts an unallocated contact without choosing an executive", () => {
    expect(
      classifyMetaInboundEnquiry({
        openLeads: [],
        activeAllocation: null,
        pool: { contactId: "contact-1", status: "unassigned" },
        convertedLead: null,
      }),
    ).toEqual({ kind: "convert_unallocated", contactId: "contact-1" });
  });

  it("links a previously converted contact to the existing lead", () => {
    expect(
      classifyMetaInboundEnquiry({
        openLeads: [],
        activeAllocation: null,
        pool: { contactId: "contact-1", status: "interested" },
        convertedLead: lead,
      }),
    ).toEqual({ kind: "previously_converted", leadId: "lead-1" });
  });

  it("flags an inactive allocated executive for admin review", () => {
    expect(
      classifyMetaInboundEnquiry({
        openLeads: [],
        activeAllocation: { ...allocation, agentActive: false },
        pool: { contactId: "contact-1", status: "assigned" },
        convertedLead: null,
      }),
    ).toEqual({ kind: "admin_review", reason: "inactive_executive" });
  });

  it("flags conflicting lead and allocation ownership", () => {
    expect(
      classifyMetaInboundEnquiry({
        openLeads: [{ id: "lead-1", assignedTo: "agent-b" }],
        activeAllocation: allocation,
        pool: { contactId: "contact-1", status: "assigned" },
        convertedLead: null,
      }),
    ).toEqual({ kind: "admin_review", reason: "conflicting_ownership" });
  });

  it("does not treat a matching owner as a conflict", () => {
    expect(
      classifyMetaInboundEnquiry({
        openLeads: [lead],
        activeAllocation: allocation,
        pool: { contactId: "contact-1", status: "assigned" },
        convertedLead: null,
      }).kind,
    ).toBe("existing_lead");
  });
});
