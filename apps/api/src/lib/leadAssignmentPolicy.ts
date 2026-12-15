/**
 * Admin-first inbound assignment.
 *
 * Global mode lives in `organizations.settings.leadAssignment` (no new column).
 * A Meta form overrides that mode only when `facebook_forms.metadata.assignmentPolicy.configured` is true.
 * Absent settings mean Admin Assignment. The round-robin engine is unchanged and runs only when that mode is selected.
 */

export const LEAD_ASSIGNMENT_SETTINGS_KEY = "leadAssignment";

export const ASSIGNMENT_MODES = ["admin", "round_robin", "specific_employee"] as const;

export type AssignmentMode = (typeof ASSIGNMENT_MODES)[number];

export type AssignmentPolicy = {
  mode: AssignmentMode;
  employeeId: string | null;
};

export const DEFAULT_ASSIGNMENT_POLICY: AssignmentPolicy = {
  mode: "admin",
  employeeId: null,
};

export type FormAssignmentConfig = {
  configured: boolean;
  mode: AssignmentMode;
  employeeId: string | null;
};

const UNCONFIGURED_FORM: FormAssignmentConfig = {
  configured: false,
  mode: "admin",
  employeeId: null,
};

export type InboundOwnership =
  | { kind: "new_enquiry" }
  | { kind: "duplicate"; ownerId: string | null }
  | { kind: "existing_lead"; ownerId: string | null }
  | { kind: "allocated_data_centre"; agentId: string }
  | { kind: "unallocated_data_centre" }
  | { kind: "previously_converted"; ownerId: string | null };

export type InboundAssignmentPlan =
  | { action: "keep"; assignedTo: string | null; startEmployeeSla: false; useRoundRobin: false }
  | { action: "assign_admin"; startEmployeeSla: false; useRoundRobin: false }
  | {
      action: "assign_specific";
      employeeId: string;
      startEmployeeSla: true;
      useRoundRobin: false;
    }
  | { action: "assign_round_robin"; startEmployeeSla: true; useRoundRobin: true }
  | {
      action: "assign_allocated";
      employeeId: string;
      startEmployeeSla: true;
      useRoundRobin: false;
    };

export function isAssignmentMode(value: unknown): value is AssignmentMode {
  return value === "admin" || value === "round_robin" || value === "specific_employee";
}

export function canChangeAssignmentSettings(role: string | null | undefined): boolean {
  return role === "admin";
}

/** Active agents and managers are the sales executives who can receive a lead. */
export function isEligibleSalesExecutive(
  role: string | null | undefined,
  isActive = true,
): boolean {
  return isActive && (role === "agent" || role === "manager");
}

/** Employee escalation starts only after a lead is held by a sales executive. */
export function shouldStartEmployeeEscalation(role: string | null | undefined): boolean {
  return isEligibleSalesExecutive(role);
}

export function parseGlobalAssignmentPolicy(settings: unknown): AssignmentPolicy {
  if (!settings || typeof settings !== "object") return { ...DEFAULT_ASSIGNMENT_POLICY };
  const raw = (settings as Record<string, unknown>)[LEAD_ASSIGNMENT_SETTINGS_KEY];
  return parsePolicyRecord(raw);
}

export function parseFormAssignmentConfig(metadata: unknown): FormAssignmentConfig {
  if (!metadata || typeof metadata !== "object") return { ...UNCONFIGURED_FORM };
  const raw = (metadata as Record<string, unknown>).assignmentPolicy;
  if (!raw || typeof raw !== "object") return { ...UNCONFIGURED_FORM };
  const record = raw as Record<string, unknown>;
  if (record.configured !== true) return { ...UNCONFIGURED_FORM };
  const policy = parsePolicyRecord(record);
  return { configured: true, mode: policy.mode, employeeId: policy.employeeId };
}

export function effectiveAssignmentPolicy(
  globalPolicy: AssignmentPolicy,
  form: FormAssignmentConfig | null | undefined,
): AssignmentPolicy {
  if (form?.configured) {
    return {
      mode: form.mode,
      employeeId: form.mode === "specific_employee" ? form.employeeId : null,
    };
  }
  return {
    mode: globalPolicy.mode,
    employeeId: globalPolicy.mode === "specific_employee" ? globalPolicy.employeeId : null,
  };
}

export function planInboundAssignment(input: {
  ownership: InboundOwnership;
  policy: AssignmentPolicy;
}): InboundAssignmentPlan {
  const ownership = input.ownership;
  if (
    ownership.kind === "duplicate" ||
    ownership.kind === "existing_lead" ||
    ownership.kind === "previously_converted"
  ) {
    return {
      action: "keep",
      assignedTo: ownership.ownerId,
      startEmployeeSla: false,
      useRoundRobin: false,
    };
  }
  if (ownership.kind === "allocated_data_centre") {
    return {
      action: "assign_allocated",
      employeeId: ownership.agentId,
      startEmployeeSla: true,
      useRoundRobin: false,
    };
  }
  return planFromMode(input.policy);
}

/**
 * Existing leads are never moved by inbound assignment, including Admin-held KIADB enquiries.
 * Returns the current owner unchanged.
 */
export function existingLeadStaysWithOwner(input: {
  assignedTo: string | null;
  leadSource?: string | null;
  projectName?: string | null;
  campaignName?: string | null;
}): { keep: true; assignedTo: string | null; moved: false } {
  void input.leadSource;
  void input.projectName;
  void input.campaignName;
  return { keep: true, assignedTo: input.assignedTo, moved: false };
}

export function nextRoundRobinIndex(lastAssignedIndex: number, assigneeCount: number): number {
  if (assigneeCount <= 0) return 0;
  const last = Number.isFinite(lastAssignedIndex) ? lastAssignedIndex : -1;
  return (last + 1) % assigneeCount;
}

function parsePolicyRecord(raw: unknown): AssignmentPolicy {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_ASSIGNMENT_POLICY };
  const record = raw as Record<string, unknown>;
  const mode = isAssignmentMode(record.mode) ? record.mode : "admin";
  const employeeId = typeof record.employeeId === "string" ? record.employeeId : null;
  return {
    mode,
    employeeId: mode === "specific_employee" ? employeeId : null,
  };
}

function planFromMode(policy: AssignmentPolicy): InboundAssignmentPlan {
  if (policy.mode === "round_robin") {
    return { action: "assign_round_robin", startEmployeeSla: true, useRoundRobin: true };
  }
  if (policy.mode === "specific_employee" && policy.employeeId) {
    return {
      action: "assign_specific",
      employeeId: policy.employeeId,
      startEmployeeSla: true,
      useRoundRobin: false,
    };
  }
  return { action: "assign_admin", startEmployeeSla: false, useRoundRobin: false };
}
