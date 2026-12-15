import { facebookForms, organizations, users } from "@propninja/db";
import { beforeEach, describe, expect, it, vi } from "vitest";

const allocateAssigneeInTransaction = vi.hoisted(() => vi.fn(async () => "exec-rr"));

vi.mock("../lib/allocateAssignee.js", () => ({
  allocateAssigneeInTransaction,
}));

const { materializeInboundAssignee } = await import("./inboundLeadAssignment.js");

const admin = {
  id: "admin-1",
  name: "PropNinja Admin",
  role: "admin",
  isActive: true,
};
const executive = {
  id: "exec-1",
  name: "Sales Executive",
  role: "agent",
  isActive: true,
};

function scriptedTx(state: {
  settings?: Record<string, unknown>;
  forms?: Array<Record<string, unknown>>;
  people?: Array<Record<string, unknown>>;
}) {
  const rowsFor = (table: unknown) => {
    if (table === organizations) return [{ settings: state.settings ?? {} }];
    if (table === facebookForms) return state.forms ?? [];
    if (table === users) return state.people ?? [];
    return [];
  };
  return {
    select: () => ({
      from: (table: unknown) => {
        const rows = rowsFor(table);
        const api = {
          where: () => api,
          orderBy: () => api,
          limit: async () => rows,
        };
        return api;
      },
    }),
    update: () => ({
      set: () => ({
        where: async () => [],
      }),
    }),
    execute: async () => [],
    insert: () => ({
      values: () => ({
        onConflictDoUpdate: async () => [],
      }),
    }),
  };
}

describe("materializeInboundAssignee", () => {
  beforeEach(() => {
    allocateAssigneeInTransaction.mockClear();
    allocateAssigneeInTransaction.mockResolvedValue("exec-rr");
  });

  it("sends a new enquiry to PropNinja Admin and does not run round robin", async () => {
    const result = await materializeInboundAssignee(
      scriptedTx({ settings: {}, people: [admin] }) as never,
      { ownership: { kind: "new_enquiry" } },
    );
    expect(result).toEqual({ assignedTo: "admin-1", keepExisting: false });
    expect(allocateAssigneeInTransaction).not.toHaveBeenCalled();
  });

  it("runs the round-robin engine when that mode is selected", async () => {
    const result = await materializeInboundAssignee(
      scriptedTx({
        settings: { leadAssignment: { mode: "round_robin" } },
        people: [admin],
      }) as never,
      { ownership: { kind: "new_enquiry" }, leadSource: "Meta Ads" },
    );
    expect(result.assignedTo).toBe("exec-rr");
    expect(allocateAssigneeInTransaction).toHaveBeenCalledOnce();
  });

  it("uses an explicit form round robin instead of the global Admin default", async () => {
    const result = await materializeInboundAssignee(
      scriptedTx({
        settings: {},
        people: [admin],
        forms: [
          {
            id: "form-row",
            assigneeIds: ["exec-1", "exec-2"],
            lastAssignedIndex: -1,
            metadata: { assignmentPolicy: { configured: true, mode: "round_robin" } },
          },
        ],
      }) as never,
      { ownership: { kind: "new_enquiry" }, formId: "form-1" },
    );
    expect(result.assignedTo).toBe("exec-1");
    expect(allocateAssigneeInTransaction).not.toHaveBeenCalled();
  });

  it("uses an explicit form specific employee", async () => {
    const result = await materializeInboundAssignee(
      scriptedTx({
        settings: {},
        people: [executive],
        forms: [
          {
            metadata: {
              assignmentPolicy: {
                configured: true,
                mode: "specific_employee",
                employeeId: "exec-1",
              },
            },
          },
        ],
      }) as never,
      { ownership: { kind: "new_enquiry" }, formId: "form-1" },
    );
    expect(result.assignedTo).toBe("exec-1");
    expect(allocateAssigneeInTransaction).not.toHaveBeenCalled();
  });

  it("ignores stored form assignees when the form is not explicitly configured", async () => {
    const result = await materializeInboundAssignee(
      scriptedTx({
        settings: {},
        people: [admin],
        forms: [
          {
            assigneeIds: ["exec-1", "exec-2"],
            assignmentStrategy: "round_robin",
            metadata: {},
          },
        ],
      }) as never,
      { ownership: { kind: "new_enquiry" }, formId: "form-1" },
    );
    expect(result.assignedTo).toBe("admin-1");
    expect(allocateAssigneeInTransaction).not.toHaveBeenCalled();
  });

  it("keeps an allocated Data Centre executive and an existing Admin KIADB owner", async () => {
    const tx = scriptedTx({
      settings: { leadAssignment: { mode: "round_robin" } },
      people: [admin],
    });
    const allocated = await materializeInboundAssignee(tx as never, {
      ownership: { kind: "allocated_data_centre", agentId: "exec-9" },
    });
    const existing = await materializeInboundAssignee(tx as never, {
      ownership: { kind: "existing_lead", ownerId: "admin-1" },
    });
    expect(allocated).toEqual({ assignedTo: "exec-9", keepExisting: false });
    expect(existing).toEqual({ assignedTo: "admin-1", keepExisting: true });
    expect(allocateAssigneeInTransaction).not.toHaveBeenCalled();
  });

  it("falls back to Admin when round robin selects nobody", async () => {
    allocateAssigneeInTransaction.mockResolvedValueOnce(null);
    const result = await materializeInboundAssignee(
      scriptedTx({
        settings: { leadAssignment: { mode: "round_robin" } },
        people: [admin],
      }) as never,
      { ownership: { kind: "new_enquiry" } },
    );
    expect(result.assignedTo).toBe("admin-1");
    expect(allocateAssigneeInTransaction).toHaveBeenCalledOnce();
  });

  it("defaults an unallocated Data Centre conversion to Admin", async () => {
    const result = await materializeInboundAssignee(
      scriptedTx({ settings: {}, people: [admin] }) as never,
      { ownership: { kind: "unallocated_data_centre" }, formId: "form-1" },
    );
    expect(result.assignedTo).toBe("admin-1");
  });
});
