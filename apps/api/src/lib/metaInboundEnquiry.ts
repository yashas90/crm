/** Pure classification for an inbound Meta enquiry. No I/O. */

export type OpenLeadFact = {
  id: string;
  assignedTo: string | null;
};

export type AllocationFact = {
  recordId: string;
  contactId: string;
  agentId: string;
  agentActive: boolean;
};

export type PoolFact = {
  contactId: string;
  status: string;
};

export type MetaInboundFacts = {
  openLeads: OpenLeadFact[];
  activeAllocation: AllocationFact | null;
  pool: PoolFact | null;
  convertedLead: OpenLeadFact | null;
};

export type MetaInboundDecision =
  | { kind: "new_customer" }
  | { kind: "existing_lead"; leadId: string }
  | { kind: "convert_allocated"; recordId: string; contactId: string; agentId: string }
  | { kind: "convert_unallocated"; contactId: string }
  | { kind: "previously_converted"; leadId: string }
  | {
      kind: "admin_review";
      reason: "inactive_executive" | "conflicting_ownership" | "ineligible_contact";
    };

const RAW_POOL_STATUS = "unassigned";

export function classifyMetaInboundEnquiry(facts: MetaInboundFacts): MetaInboundDecision {
  const open = facts.openLeads;
  const allocation = facts.activeAllocation;

  if (open.length > 1) {
    return { kind: "admin_review", reason: "conflicting_ownership" };
  }

  const lead = open[0] ?? null;
  if (lead && allocation && lead.assignedTo && allocation.agentId !== lead.assignedTo) {
    return { kind: "admin_review", reason: "conflicting_ownership" };
  }

  if (lead) {
    return { kind: "existing_lead", leadId: lead.id };
  }

  if (facts.convertedLead) {
    return { kind: "previously_converted", leadId: facts.convertedLead.id };
  }

  if (allocation && !allocation.agentActive) {
    return { kind: "admin_review", reason: "inactive_executive" };
  }

  if (allocation) {
    return {
      kind: "convert_allocated",
      recordId: allocation.recordId,
      contactId: allocation.contactId,
      agentId: allocation.agentId,
    };
  }

  if (facts.pool?.status === RAW_POOL_STATUS) {
    return { kind: "convert_unallocated", contactId: facts.pool.contactId };
  }

  if (facts.pool) {
    return { kind: "admin_review", reason: "ineligible_contact" };
  }

  return { kind: "new_customer" };
}
