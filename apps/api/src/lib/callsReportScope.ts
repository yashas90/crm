export type CallsReportViewer = {
  id: string;
  role: "admin" | "manager" | "agent";
};

export type CallsReportUserScope = {
  userId?: string;
  userIds?: string[];
};

export type ResolveCallsReportUserScopeInput = CallsReportUserScope & {
  viewer: CallsReportViewer;
  canViewAllReports: boolean;
  teamUserIds: string[];
};

export type ManagerTeamMember = {
  id: string;
  role: string;
  reportingToId: string | null;
  generalManagerId: string | null;
};

/**
 * Direct reports stay on the manager who is named in `reporting_to_id` or
 * `general_manager_id`. When nobody in the organization has either link, the
 * hierarchy is unconfigured and field staff (agents and managers) stay visible.
 * Admins stay out of that fallback. A configured line does not widen to other teams.
 */
export function resolveManagerTeamIds(managerId: string, members: ManagerTeamMember[]): string[] {
  const hierarchyConfigured = members.some(
    (member) => member.reportingToId !== null || member.generalManagerId !== null,
  );
  const direct = members
    .filter((member) => member.reportingToId === managerId || member.generalManagerId === managerId)
    .map((member) => member.id);

  if (hierarchyConfigured) {
    return uniqueIds([managerId, ...direct]);
  }

  const fieldStaff = members
    .filter((member) => member.role === "agent" || member.role === "manager")
    .map((member) => member.id);
  return uniqueIds([managerId, ...fieldStaff]);
}

/**
 * Agents always see themselves. Managers without org-wide report access are limited
 * to the team from `resolveManagerTeamIds`. Admins (`reports:view_all`) keep the
 * requested user filter, or the organization when it is omitted. Ordinary managers
 * cannot widen that filter past their team.
 */
export function resolveCallsReportUserScope(
  input: ResolveCallsReportUserScopeInput,
): CallsReportUserScope | { forbidden: string } {
  const { viewer, canViewAllReports } = input;
  const requested = uniqueIds(
    input.userIds?.length ? input.userIds : input.userId ? [input.userId] : [],
  );

  if (viewer.role === "agent") {
    return { userId: undefined, userIds: [viewer.id] };
  }

  if (canViewAllReports) {
    if (requested.length === 0) {
      return { userId: input.userId, userIds: input.userIds };
    }
    return { userId: undefined, userIds: requested };
  }

  const teamIds = uniqueIds(input.teamUserIds.length > 0 ? input.teamUserIds : [viewer.id]);
  const teamSet = new Set(teamIds);

  if (requested.length === 0) {
    return { userId: undefined, userIds: teamIds };
  }

  const allowed = requested.filter((id) => teamSet.has(id));
  if (allowed.length === 0) {
    return { forbidden: "User filter is outside your team" };
  }

  return { userId: undefined, userIds: allowed };
}

function uniqueIds(ids: string[]) {
  return [...new Set(ids)];
}

/** With Team adds direct reports. An empty tree does not widen the selection to the organization. */
export function expandTeamUserIds(selectedIds: string[], directReportIds: string[]) {
  return uniqueIds([...selectedIds, ...directReportIds]);
}
