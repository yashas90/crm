/** Bottom-bar destinations. Every other registered tab stays reachable from More. */
export const FIELD_PRIMARY_TABS = ["HomeTab", "LeadsTab", "VisitsTab"] as const;

export function resolveCallsRoute(routeNames: readonly string[]): "CallingTab" | "DialPadTab" {
  return routeNames.includes("CallingTab") ? "CallingTab" : "DialPadTab";
}

export function isPrimaryTab(routeName: string, callsRoute: string): boolean {
  return (
    routeName === "HomeTab" ||
    routeName === "LeadsTab" ||
    routeName === "VisitsTab" ||
    routeName === callsRoute
  );
}

export function moreSection(routeName: string): "Work" | "Performance" | "Account" {
  if (
    routeName === "PipelineTab" ||
    routeName === "TasksTab" ||
    routeName === "TodayTab" ||
    routeName === "MyLeadsTab" ||
    routeName === "DialPadTab"
  ) {
    return "Work";
  }
  if (
    routeName === "LeaderboardTab" ||
    routeName === "TeamTab" ||
    routeName === "NotificationsTab"
  ) {
    return "Performance";
  }
  return "Account";
}
