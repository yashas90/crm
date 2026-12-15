/** URL prefixes for the (dashboard) route group (group name is not in the path). */
export const DASHBOARD_PREFIXES = [
  "/leads",
  "/pipeline",
  "/reports",
  "/projects",
  "/developers",
  "/users",
  "/settings",
  "/documents",
  "/analytics",
  "/command-centre",
  "/performance",
  "/site-visits",
  "/bookings",
  "/tasks",
  "/sla",
  "/whatsapp",
  "/tcf",
  "/incentives",
  "/approvals",
  "/appraisals",
  "/leaderboard",
  "/locations",
  "/calling-data",
  "/my-calling-data",
  "/workspace",
] as const;

export const PUBLIC_PATHS = [
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
  "/sitevisit",
] as const;

export function isPublicPath(pathname: string) {
  return PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

export function isDashboardPath(pathname: string) {
  if (pathname === "/") return true;
  return DASHBOARD_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}
