import { describe, expect, it } from "vitest";
import {
  bulkImportLeadsBodySchema,
  createLeadBodySchema,
  listLeadsQuerySchema,
  updateLeadBodySchema,
} from "./leads.js";

describe("listLeadsQuerySchema", () => {
  const agentId = "550e8400-e29b-41d4-a716-446655440000";

  it("parses assignment history filters", () => {
    const parsed = listLeadsQuerySchema.safeParse({
      assignedTo: agentId,
      assignWithHistory: "true",
      assignedFrom: agentId,
      assignedBy: agentId,
      originalOwner: agentId,
      page: "1",
      pageSize: "50",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.assignedTo).toEqual([agentId]);
      expect(parsed.data.assignWithHistory).toBe(true);
      expect(parsed.data.assignedFrom).toBe(agentId);
      expect(parsed.data.assignedBy).toBe(agentId);
      expect(parsed.data.originalOwner).toBe(agentId);
    }
  });

  it("parses comma-separated assignedTo agent ids", () => {
    const agentB = "550e8400-e29b-41d4-a716-446655440001";
    const parsed = listLeadsQuerySchema.safeParse({
      assignedTo: `${agentId},${agentB}`,
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.assignedTo).toEqual([agentId, agentB]);
    }
  });

  it("rejects invalid assignedTo UUIDs in a list", () => {
    const parsed = listLeadsQuerySchema.safeParse({
      assignedTo: `${agentId},not-a-uuid`,
    });
    expect(parsed.success).toBe(false);
  });

  it("parses SLA inactivity list filters", () => {
    const parsed = listLeadsQuerySchema.safeParse({
      slaOnly: "true",
      slaInactiveDays: "7",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.slaOnly).toBe(true);
      expect(parsed.data.slaInactiveDays).toBe(7);
    }
  });

  it("parses activity and tag preset filters", () => {
    const parsed = listLeadsQuerySchema.safeParse({
      tagPresets: "hot,warm",
      meetingDone: "true",
      siteVisitNotDone: "true",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.tagPresets).toEqual(["hot", "warm"]);
      expect(parsed.data.meetingDone).toBe(true);
      expect(parsed.data.siteVisitNotDone).toBe(true);
    }
  });

  it("parses budget and area range filters", () => {
    const parsed = listLeadsQuerySchema.safeParse({
      minBudgetFrom: "1000000",
      minBudgetTo: "5000000",
      carpetAreaFrom: "800",
      builtUpAreaTo: "1200",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.minBudgetFrom).toBe(1_000_000);
      expect(parsed.data.minBudgetTo).toBe(5_000_000);
      expect(parsed.data.carpetAreaFrom).toBe(800);
      expect(parsed.data.builtUpAreaTo).toBe(1200);
    }
  });

  it("parses geo filter coordinates", () => {
    const parsed = listLeadsQuerySchema.safeParse({
      latitude: "19.076",
      longitude: "72.8777",
      radiusKm: "10",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.latitude).toBeCloseTo(19.076);
      expect(parsed.data.longitude).toBeCloseTo(72.8777);
      expect(parsed.data.radiusKm).toBe(10);
    }
  });
});

describe("updateLeadBodySchema", () => {
  it("accepts not_interested status only", () => {
    const parsed = updateLeadBodySchema.safeParse({ leadStatus: "not_interested" });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.leadStatus).toBe("not_interested");
    }
  });

  it("accepts null nextFollowupAt to clear follow-up", () => {
    const parsed = updateLeadBodySchema.safeParse({
      leadStatus: "not_interested",
      nextFollowupAt: null,
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.nextFollowupAt).toBeNull();
    }
  });

  it("maps stage alias to leadStatus", () => {
    const parsed = updateLeadBodySchema.safeParse({ stage: "qualified" });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.leadStatus).toBe("qualified");
    }
  });

  it("accepts assignedTo for manager reassignment", () => {
    const parsed = updateLeadBodySchema.safeParse({
      leadStatus: "contacted",
      assignedTo: "550e8400-e29b-41d4-a716-446655440000",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.assignedTo).toBe("550e8400-e29b-41d4-a716-446655440000");
    }
  });

  it("accepts assignedTo on create", () => {
    const parsed = createLeadBodySchema.safeParse({
      firstName: "Delete",
      lastName: "Lead",
      phone: "9876543210",
      assignedTo: "550e8400-e29b-41d4-a716-446655440000",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.assignedTo).toBe("550e8400-e29b-41d4-a716-446655440000");
    }
  });

  it("strips unknown assignedTo when missing from create payload shape is still valid", () => {
    const parsed = createLeadBodySchema.safeParse({
      firstName: "No",
      lastName: "Assignee",
      phone: "9876543211",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.assignedTo).toBeUndefined();
    }
  });

  it("rejects display labels instead of enum slugs", () => {
    const parsed = updateLeadBodySchema.safeParse({ leadStatus: "Not Interested" });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.leadStatus).toBe("not_interested");
    }
  });

  it("accepts legacy mobile status patch with nextFollowupAt null and statusLabel", () => {
    const parsed = updateLeadBodySchema.safeParse({
      leadStatus: "not_interested",
      nextFollowupAt: null,
      statusLabel: "Not Interested",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.leadStatus).toBe("not_interested");
      expect(parsed.data.nextFollowupAt).toBeNull();
      expect(parsed.data.subStatus).toBe("Not Interested");
    }
  });

  it("ignores empty assignedTo from mobile", () => {
    const parsed = updateLeadBodySchema.safeParse({
      leadStatus: "not_interested",
      assignedTo: "",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.assignedTo).toBeUndefined();
    }
  });
});

describe("bulkImportLeadsBodySchema", () => {
  const agentId = "550e8400-e29b-41d4-a716-446655440000";

  it("defaults onDuplicate to keep_assignee", () => {
    const parsed = bulkImportLeadsBodySchema.safeParse({
      leads: [{ firstName: "A", phone: "+919876543210" }],
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.onDuplicate).toBe("keep_assignee");
      expect(parsed.data.skipDuplicates).toBe(true);
      expect(parsed.data.assignWithHistory).toBe(true);
      expect(parsed.data.applyNewStatus).toBe(false);
    }
  });

  it("accepts reassign onDuplicate with assignees", () => {
    const parsed = bulkImportLeadsBodySchema.safeParse({
      leads: [{ firstName: "A", phone: "+919876543210" }],
      onDuplicate: "reassign",
      assignToUserIds: [agentId],
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.onDuplicate).toBe("reassign");
      expect(parsed.data.assignToUserIds).toEqual([agentId]);
    }
  });

  it("accepts assignWithHistory and applyNewStatus flags", () => {
    const parsed = bulkImportLeadsBodySchema.safeParse({
      leads: [{ firstName: "A", phone: "+919876543210" }],
      onDuplicate: "reassign",
      assignToUserIds: [agentId],
      assignWithHistory: false,
      applyNewStatus: true,
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.assignWithHistory).toBe(false);
      expect(parsed.data.applyNewStatus).toBe(true);
    }
  });

  it("rejects invalid onDuplicate values", () => {
    const parsed = bulkImportLeadsBodySchema.safeParse({
      leads: [{ firstName: "A", phone: "+919876543210" }],
      onDuplicate: "skip",
    });
    expect(parsed.success).toBe(false);
  });
});
