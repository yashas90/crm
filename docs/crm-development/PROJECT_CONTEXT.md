# PropNinja CRM — Project Context

**Source of truth for day-to-day engineering.** Deep discovery remains in `docs/crm-audit/`; this file is the short always-read entry point.

## Current employee release

Android **1.0.54** (versionCode 55) is the employee release. The Calling Data header stays compact and a confirmed completed contact leaves the list. Physical handset install is pending. If a phone scrolls by itself, collect Profile → Share diagnostic report before another list change. The APK, checksum, and certificate are in `CHANGELOG.md`.

## Product

Single-tenant channel-partner CRM for real-estate sales ops: leads, calling, site visits, projects/units, WhatsApp, Meta ads intake, GPS tracking, TCF/incentives/leaderboard.

Out of scope here: full HRMS, property marketplace platform, Exotel/WATI unless separately approved.

Phase 4A individual targets have conditional local acceptance on migration 0076. Operational targets stay separate from Phase 9 incentive eligibility. Confirmed-booking achievement remains deferred to Phase 7. Phase 5 uses the existing `projects.builder_name` field for developer name and project lists. No developer table was added. Phase 6 site visits keep the existing status check and use `confirmed_by_client` for manual confirmation. Only completed visits count toward the existing individual visit targets. Phase 7 confirmed-booking achievement counts booked and sold `sales_bookings` rows by the immutable booking-time owner and original booking month. Migration 0077 is applied on the isolated Phase 7 test database.

## Stack (verified)

| Layer | Tech |
|-------|------|
| Monorepo | pnpm 9 + Turborepo |
| API | Hono + TypeScript |
| Web | Next.js 15 |
| Mobile | Expo 53 |
| DB | PostgreSQL + Drizzle (92 tables, 73 migrations) |
| Jobs | Optional Redis/BullMQ + in-process timers; `SCHEDULER_MODE` ownership + `runExclusiveJob` locks (Phase 1B) |
| Deploy | Railway / Vercel / EAS |

## Roles

`admin` | `manager` | `agent` — permissions in `@propninja/types`.

## Auth (Phase 0.1 corrected)

- Web: HttpOnly JWT cookie + `propninja_session` middleware marker; profile in localStorage only.
- Mobile: Bearer JWT in SecureStore.
- Do not redesign auth without an approved phase.

## Doc map

| Need | Document |
|------|----------|
| Architecture decisions | `ARCHITECTURE_DECISIONS.md` |
| Business invariants | `BUSINESS_INVARIANTS.md` |
| Workflow / commands | `DEVELOPMENT_WORKFLOW.md` |
| Feature IDs | `FEATURE_REGISTRY.md` → audit `29_*` |
| Defects / decisions | `KNOWN_ISSUES.md` |
| Change log | `CHANGELOG.md` |
| Full audit | `docs/crm-audit/00`–`30` |
| Phase 1A tracker | `phase-1a/PROGRESS.md` |
| Phase 1B tracker / report | `phase-1b/PROGRESS.md`, `phase-1b/20_PHASE_1B_FINAL_REPORT.md` |
| Phase 1C tracker / report | `phase-1c/PROGRESS.md`, `phase-1c/11_PHASE_1C_FINAL_REPORT.md` |
| Phase 2 product plan | `phase-2/PROGRESS.md`, `phase-2/20_PHASE_2_FINAL_REPORT.md` |
| Phase 2.1 baseline | `phase-2.1/05_PHASE_2_1_FINAL_REPORT.md` |
| Phase 3 tracker / report | `phase-3/PROGRESS.md`, `phase-3/18_PRODUCT_REQUIREMENTS_COMPLETENESS.md` |
| Phase 3B follow-ups | `phase-3b/PROGRESS.md`, `phase-3b/25_PHASE_3B_FINAL_VERIFICATION_REPORT.md`. Conditionally accepted for local development at `f9b4c65` |
| Phase 3C escalation plan | `phase-3c/66_FINAL_PERSONAL_SIM_IMPLEMENTATION_READINESS_REPORT.md`. D-3C-13 approved. Corrected schema not applied |
| Product roadmap | `product-roadmap/MASTER_PRODUCT_REQUIREMENTS.md` |

## Module ownership (primary)

| Module | Primary code |
|--------|----------------|
| Leads / assignment | `apps/api/src/services/*lead*`, `routes/leads*` |
| Calling / reports | `combinedCallStats`, `loadCombinedCallEvents`, `reportService`, mobile dialer |
| Tracking | `locationRoutes`, tracking jobs |
| Meta / WA | `integrations*`, meta/whatsapp services + jobs |
| Web UI | `apps/web/src/app/(dashboard)` |
| Mobile UI | `apps/mobile/src/screens` |
