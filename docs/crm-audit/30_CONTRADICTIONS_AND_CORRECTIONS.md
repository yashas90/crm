# 30 — Phase 0 Contradictions & Corrections

Phase 0.1 re-read `docs/crm-audit/` and re-checked source. Findings below **supersede** conflicting Phase 0 text until those files are rewritten.

---

## Critical / High corrections

| # | Phase 0 claim | Verified reality | Impact |
|---|---------------|------------------|--------|
| C1 | **93** DB tables | **92** `pgTable(` in `packages/db/src/schema/index.ts` | Count error in 00, 07, 26, AUDIT_PROGRESS |
| C2 | **S1 High: JWT in localStorage** | Web `getToken()` returns `null`; JWT is **HttpOnly**; localStorage stores `propninja_user` profile only; legacy `propninja_token` cleared on setAuth | Downgrade/replace S1; backlog P1-2 largely **done**; residual XSS risk is cookie-authenticated fetch + CSRF header forgeability from XSS, not raw JWT theft |
| C3 | Mobile screens **~34** | **32** `*Screen.tsx` under `apps/mobile/src/screens` | Count correction |
| C4 | HTTP endpoints **~200+** as primary metric | **364** method registrations across route files; **48** `app.route` mounts; unique public paths still ~200+ but unproven without OpenAPI | Prefer dual metrics going forward |
| C5 | Backlog “Move JWT to HttpOnly” as open P1 | Already implemented in `apps/web/src/lib/auth.ts` | Close or re-scope P1-2 |

---

## Medium corrections / clarifications

| # | Phase 0 claim | Verified reality |
|---|---------------|------------------|
| C6 | CLAUDE.md “Next.js 14” in workspace rule header vs stack | Apps use **Next.js 15.3.9** (package.json). Audit stack docs were correct; root guidance in CLAUDE.md still mentions 14 in places historically — treat package.json as truth |
| C7 | Demo auth “disabled for login” (matrix DEMO) | Local `ALLOW_DEMO_AUTH=true`; flag exists; exact login bypass path still needs product confirmation — classify **PARTIAL / docs drift**, not confidently disabled |
| C8 | Dual job schedulers as simple either/or | `startBackgroundJobs`: Meta continuity **always**; if BullMQ starts, **overlap** subset still runs in-process (age-out, purge, tracking, SLA, tasks, WA blaster, contact pool, approval, leaderboard) |
| C9 | Middleware gaps | Confirmed: `DASHBOARD_PREFIXES` lacks `/calling-data`, `/locations`, `/locations/*` while sidebar links them |
| C10 | “~55+ features” approximate | Replaced by **29_FEATURE_REGISTRY.md** (72 IMPL + partials/missing) |

---

## Confirmed (Phase 0 still accurate)

- 3 apps + 5 packages; pnpm + Turbo; Hono API; Expo 53; Drizzle; Railway/Vercel/EAS  
- 73 migrations  
- 68 web pages  
- 3 roles admin/manager/agent  
- 112 permission strings  
- Single-tenant operation  
- Wipe script risk class remains  
- No Exotel / WATI / full HRMS / call recordings / marketplace link  
- Integration code present; live send/call not verified this phase  

---

## Unsupported / still unverified

- Production talk-time accuracy after prior Hemashree fixes (needs authorized read-only prod sampling)  
- Staging environment existence  
- Full CI green on this workstation (Node 22 vs CI Node 20)  
- Exact PostgreSQL major on local listener (17/18 installs present; version string not read)  

---

## Doc update policy

Primary corrected narrative lives in Phase 0.1 files (`27`–`30`, `28`). Legacy files `00`/`11`/`23`/`26` should be read with this errata until explicitly rewritten.
