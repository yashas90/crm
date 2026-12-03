# 04 — Authorization Implementation

## Changes

1. **`apps/web/src/lib/dashboard-paths.ts`** (new) — canonical `DASHBOARD_PREFIXES` including `/locations` and `/calling-data`.
2. **`apps/web/src/middleware.ts`** — imports path helpers; session cookie gate applies to new prefixes.
3. **`.cursor/rules/05-web-development.mdc`** — updated pointer.
4. **Tests** — `dashboard-paths.test.ts`, expanded `locationRoutes.test.ts`, `contactPoolAuthz.test.ts`, `securityAudit.test.ts`.

## Non-changes (intentional)

- No permission model redesign.
- No manager GPS expansion (requires management approval).
- No auth redesign / cookie scheme changes.
- API location/admin/agent gates left as existing `requireAdmin` / `isAdmin` / `role === "agent"`.

## Expected behavioral change

Unauthenticated browsers hitting `/locations` or `/calling-data` now redirect to `/login` instead of rendering the dashboard shell. Authorized users unchanged.
