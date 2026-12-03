import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { isDashboardPath, isPublicPath } from "./lib/dashboard-paths";

/** Must match SESSION_COOKIE_NAME / SESSION_COOKIE_VALUE in lib/auth.ts */
const SESSION_COOKIE_NAME = "propninja_session";
const SESSION_COOKIE_VALUE = "1";

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (!isDashboardPath(pathname) || isPublicPath(pathname)) {
    return NextResponse.next();
  }

  const hasSession = request.cookies.get(SESSION_COOKIE_NAME)?.value === SESSION_COOKIE_VALUE;
  if (!hasSession) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = "";
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    /*
     * Run on page routes only; skip static assets and Next internals.
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
