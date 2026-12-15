import { describe, expect, it } from "vitest";
import {
  canChangeAssignmentSettings,
  effectiveAssignmentPolicy,
  existingLeadStaysWithOwner,
  parseFormAssignmentConfig,
  parseGlobalAssignmentPolicy,
  planInboundAssignment,
  shouldStartEmployeeEscalation,
} from "./leadAssignmentPolicy.js";

const admin = "admin-propninja";
const executive = "exec-1";
const other = "exec-2";
const globalAdmin = { mode: "admin" as const, employeeId: null };

describe("lead assignment policy", () => {
  it("defaults a missing setting to Admin Assignment", () => {
    expect(parseGlobalAssignmentPolicy({})).toEqual(globalAdmin);
    expect(parseGlobalAssignmentPolicy(null)).toEqual(globalAdmin);
    expect(parseGlobalAssignmentPolicy({ leadAssignment: { mode: "nope" } })).toEqual(globalAdmin);
  });

  it("assigns a new enquiry to Admin by default", () => {
    expect(
      planInboundAssignment({
        ownership: { kind: "new_enquiry" },
        policy: globalAdmin,
      }),
    ).toEqual({
      action: "assign_admin",
      startEmployeeSla: false,
      useRoundRobin: false,
    });
  });

  it("lets an explicit form Round Robin override global Admin", () => {
    const form = parseFormAssignmentConfig({
      assignmentPolicy: { configured: true, mode: "round_robin" },
    });
    const policy = effectiveAssignmentPolicy(globalAdmin, form);
    expect(policy.mode).toBe("round_robin");
    expect(
      planInboundAssignment({ ownership: { kind: "new_enquiry" }, policy }).useRoundRobin,
    ).toBe(true);
  });

  it("lets an explicit form Specific Employee override global Admin", () => {
    const form = parseFormAssignmentConfig({
      assignmentPolicy: { configured: true, mode: "specific_employee", employeeId: executive },
    });
    const policy = effectiveAssignmentPolicy(globalAdmin, form);
    expect(planInboundAssignment({ ownership: { kind: "new_enquiry" }, policy })).toMatchObject({
      action: "assign_specific",
      employeeId: executive,
      useRoundRobin: false,
    });
  });

  it("uses the global mode when the form is not explicitly configured", () => {
    const form = parseFormAssignmentConfig({
      assignmentPolicy: { configured: false },
      assigneeIds: [other],
    });
    expect(form.configured).toBe(false);
    expect(effectiveAssignmentPolicy({ mode: "round_robin", employeeId: null }, form).mode).toBe(
      "round_robin",
    );
    expect(effectiveAssignmentPolicy(globalAdmin, form)).toEqual(globalAdmin);
    expect(effectiveAssignmentPolicy(globalAdmin, null)).toEqual(globalAdmin);
  });

  it("keeps the existing owner of a duplicate enquiry", () => {
    expect(
      planInboundAssignment({
        ownership: { kind: "duplicate", ownerId: executive },
        policy: { mode: "specific_employee", employeeId: other },
      }),
    ).toEqual({
      action: "keep",
      assignedTo: executive,
      startEmployeeSla: false,
      useRoundRobin: false,
    });
  });

  it("keeps the allocated Data Centre executive", () => {
    expect(
      planInboundAssignment({
        ownership: { kind: "allocated_data_centre", agentId: executive },
        policy: globalAdmin,
      }),
    ).toMatchObject({ action: "assign_allocated", employeeId: executive, useRoundRobin: false });
  });

  it("sends an unallocated Data Centre conversion through the mode and defaults to Admin", () => {
    expect(
      planInboundAssignment({
        ownership: { kind: "unallocated_data_centre" },
        policy: globalAdmin,
      }).action,
    ).toBe("assign_admin");
    expect(
      planInboundAssignment({
        ownership: { kind: "unallocated_data_centre" },
        policy: { mode: "specific_employee", employeeId: executive },
      }),
    ).toMatchObject({ action: "assign_specific", employeeId: executive });
  });

  it("does not auto-reassign an existing lead, including an Admin-held KIADB enquiry", () => {
    const kept = existingLeadStaysWithOwner({
      assignedTo: admin,
      leadSource: "Meta Ads",
      projectName: "KIADB",
      campaignName: "KIADB recovered",
    });
    expect(kept).toEqual({ keep: true, assignedTo: admin, moved: false });
    expect(
      planInboundAssignment({
        ownership: { kind: "existing_lead", ownerId: admin },
        policy: { mode: "round_robin", employeeId: null },
      }),
    ).toEqual({
      action: "keep",
      assignedTo: admin,
      startEmployeeSla: false,
      useRoundRobin: false,
    });
  });

  it("keeps a previously converted contact with its sales owner", () => {
    expect(
      planInboundAssignment({
        ownership: { kind: "previously_converted", ownerId: executive },
        policy: globalAdmin,
      }),
    ).toMatchObject({ action: "keep", assignedTo: executive });
  });

  it("does not start the employee SLA while Admin holds the lead", () => {
    expect(shouldStartEmployeeEscalation("admin")).toBe(false);
    expect(shouldStartEmployeeEscalation(null)).toBe(false);
    expect(
      planInboundAssignment({ ownership: { kind: "new_enquiry" }, policy: globalAdmin })
        .startEmployeeSla,
    ).toBe(false);
  });

  it("starts the employee timer once the lead is assigned to a sales executive", () => {
    expect(shouldStartEmployeeEscalation("agent")).toBe(true);
    expect(shouldStartEmployeeEscalation("manager")).toBe(true);
    expect(
      planInboundAssignment({
        ownership: { kind: "new_enquiry" },
        policy: { mode: "specific_employee", employeeId: executive },
      }).startEmployeeSla,
    ).toBe(true);
  });

  it("allows only an admin to change assignment settings", () => {
    expect(canChangeAssignmentSettings("admin")).toBe(true);
    expect(canChangeAssignmentSettings("manager")).toBe(false);
    expect(canChangeAssignmentSettings("agent")).toBe(false);
  });

  it("still selects round robin when that mode is chosen", () => {
    expect(
      planInboundAssignment({
        ownership: { kind: "new_enquiry" },
        policy: { mode: "round_robin", employeeId: null },
      }),
    ).toMatchObject({ action: "assign_round_robin", useRoundRobin: true });
  });
});
