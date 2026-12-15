export type HierarchyRole = "admin" | "manager" | "agent" | string;

export type HierarchyMember = {
  id: string;
  role: HierarchyRole;
  isActive: boolean;
  reportingToId: string | null;
  generalManagerId: string | null;
  orgId?: string;
};

/** Stored in organizations.settings.reportingHierarchy. No extra table. */
export type ReportingHierarchySettings = {
  mode: "legacy_single_manager" | "explicit";
  /** Earliest active manager, recorded when a second manager is added. */
  legacyManagerId: string | null;
};

export const DEFAULT_HIERARCHY_SETTINGS: ReportingHierarchySettings = {
  mode: "legacy_single_manager",
  legacyManagerId: null,
};

export type ReportingScope = {
  userIds: string[];
  /** True when this viewer still sees employees who have no manager. */
  seesUnassignedEmployees: boolean;
};

function uniqueIds(ids: string[]) {
  return [...new Set(ids)];
}

function reportsTo(member: HierarchyMember, managerId: string) {
  return member.reportingToId === managerId || member.generalManagerId === managerId;
}

function primaryManagerId(member: HierarchyMember) {
  return member.reportingToId ?? member.generalManagerId;
}

function isFieldStaff(member: HierarchyMember) {
  return member.role === "agent" || member.role === "manager";
}

/**
 * Who a viewer may see.
 *
 * Explicit mode is the permanent rule: a manager sees themselves and people who
 * name them in reporting_to_id or general_manager_id. Unassigned employees stay
 * with CEO/Admin.
 *
 * Legacy mode keeps the current single-manager organization working until an
 * admin activates the permanent hierarchy. The first saved relationship does
 * not remove everyone else. A second manager does not inherit unassigned
 * employees. The earliest manager keeps those people until activation.
 */
export function resolveReportingScope(input: {
  viewerId: string;
  viewerRole: HierarchyRole;
  members: HierarchyMember[];
  settings?: ReportingHierarchySettings;
}): ReportingScope {
  const settings = input.settings ?? DEFAULT_HIERARCHY_SETTINGS;
  const members = input.members;

  if (input.viewerRole === "admin") {
    return {
      userIds: uniqueIds(members.map((member) => member.id)),
      seesUnassignedEmployees: true,
    };
  }

  if (input.viewerRole === "agent") {
    return { userIds: [input.viewerId], seesUnassignedEmployees: false };
  }

  const direct = members
    .filter((member) => reportsTo(member, input.viewerId))
    .map((member) => member.id);
  const activeManagers = members.filter((member) => member.role === "manager" && member.isActive);

  if (settings.mode === "explicit") {
    return {
      userIds: uniqueIds([input.viewerId, ...direct]),
      seesUnassignedEmployees: false,
    };
  }

  if (activeManagers.length <= 1) {
    const fieldStaff = members.filter(isFieldStaff).map((member) => member.id);
    return {
      userIds: uniqueIds([input.viewerId, ...fieldStaff]),
      seesUnassignedEmployees: true,
    };
  }

  if (settings.legacyManagerId === input.viewerId) {
    const kept = members.filter((member) => {
      if (!isFieldStaff(member)) return false;
      if (member.id === input.viewerId) return true;
      const primary = primaryManagerId(member);
      return primary === null || primary === input.viewerId;
    });
    return {
      userIds: uniqueIds(kept.map((member) => member.id)),
      seesUnassignedEmployees: true,
    };
  }

  return {
    userIds: uniqueIds([input.viewerId, ...direct]),
    seesUnassignedEmployees: false,
  };
}

export function reportingCycle(
  members: HierarchyMember[],
  subjectId: string,
  nextManagerId: string,
) {
  const byId = new Map(members.map((member) => [member.id, member]));
  const seen = new Set<string>();
  let cursor: string | null = nextManagerId;
  while (cursor) {
    if (cursor === subjectId || seen.has(cursor)) return true;
    seen.add(cursor);
    cursor = byId.get(cursor)?.reportingToId ?? null;
  }
  return false;
}

/** Returns an error message, or null when the assignment is allowed. */
export function validateReportingAssignment(
  members: HierarchyMember[],
  subjectId: string,
  nextManagerId: string | null,
): string | null {
  const subject = members.find((member) => member.id === subjectId);
  if (!subject) return "Employee was not found in this organization";
  if (nextManagerId === null) return null;
  if (nextManagerId === subjectId) return "A person cannot report to themselves";

  const manager = members.find((member) => member.id === nextManagerId);
  if (!manager) return "The selected manager was not found in this organization";
  if (subject.orgId && manager.orgId && subject.orgId !== manager.orgId) {
    return "Reporting relationships must stay inside the organization";
  }
  if (!manager.isActive) return "Employees cannot be assigned to an inactive manager";

  if (subject.role === "admin") {
    return "An admin is not placed under another person";
  }
  if (subject.role === "manager" && manager.role !== "admin") {
    return "Managers report directly to an admin";
  }
  if (subject.role === "agent" && manager.role !== "manager") {
    return "An employee reports to one active manager";
  }
  if (subject.role !== "admin" && subject.role !== "manager" && subject.role !== "agent") {
    return "This role cannot be placed in the reporting line";
  }
  if (reportingCycle(members, subjectId, nextManagerId)) {
    return "That assignment would create a circular reporting line";
  }
  return null;
}
