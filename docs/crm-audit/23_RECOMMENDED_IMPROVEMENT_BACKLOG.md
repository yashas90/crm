# 23 — Recommended Improvement Backlog

**No implementation without management approval.**

## P0 — Critical

| ID | Problem | Evidence | Impact | Solution sketch | Complexity | Regression | Acceptance |
|----|---------|----------|--------|-----------------|------------|------------|------------|
| P0-1 | Dangerous wipe script reachable | scripts/wipe-production-db.ts | Data loss | Hard-disable unless explicit ENV+TTY confirm | S | Low | Cannot wipe without dual confirm |
| P0-2 | Dual job schedulers | startBackgroundJobs | Duplicate WA/email/Meta | Run either BullMQ or timers, not both | M | Med | Exactly-once job ticks in staging |
| P0-3 | Web middleware gaps | middleware.ts | Auth bypass surface | Include all dashboard prefixes | S | Low | Unauth redirect for locations/calling-data |

## P1 — Major business

| ID | Problem | Evidence | Impact | Solution | Complexity | Regression | Acceptance |
|----|---------|----------|--------|----------|------------|------------|------------|
| P1-1 | Auto-log talk-time OEM gaps | CallLog TYPE filter history | Under-reported talk | Ship APK with broadened native read + longer retries | M | Med | Device UNKNOWN calls log duration>0 |
| P1-2 | ~~JWT localStorage~~ → residual cookie XSS | Phase 0.1: HttpOnly already shipped | XSS session *abuse* (not JWT theft) | CSP + SameSite/CSRF review; close original HttpOnly task | S | Med | No JWT in localStorage (already true); CSP headers verified |
| P1-3 | Docs/env drift | CLAUDE demo auth | Mis-ops | Align docs with code | S | Low | Docs match auth.ts |
| P1-4 | Staging environment | Missing | Prod-only testing | Railway/Vercel staging | M | Low | Preview deploys + DB |

## P2 — Performance / UX

| ID | Problem | Solution | Complexity |
|----|---------|----------|------------|
| P2-1 | Call report JS aggregation scale | Push aggregates to SQL | L |
| P2-2 | Unify UI packages | Single design system | M |
| P2-3 | Adopt or delete `@propninja/brand` | Wire tokens | S |
| P2-4 | OpenAPI generation | From Hono routes | M |

## P3 — Optional enhancements

| ID | Idea |
|----|------|
| P3-1 | 2FA for admins |
| P3-2 | Call recording (if legal/ops want) |
| P3-3 | True multi-tenant |
| P3-4 | Exotel — only if product requires |
| P3-5 | HRMS — separate product decision |

All items need: affected modules list, tests, and explicit approval before coding.
