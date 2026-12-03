# 00 — Executive Summary

PropNinja CRM is a **production pnpm/Turbo monorepo** with three apps (Hono API, Next.js web, Expo mobile), PostgreSQL via Drizzle (**92** tables), and integrations for Meta, WhatsApp, SMS, email, storage, and field GPS — operated as a **single-tenant** channel-partner CRM.

> **Phase 0.1 (2026-12-03):** Counts and JWT storage re-verified. See `27_PHASE_0_1_VALIDATION_REPORT.md` and `30_CONTRADICTIONS_AND_CORRECTIONS.md`. Stack retention approved; no rewrite proposed.

## Snapshot counts (Phase 0.1 verified)

| Metric | Count |
|--------|------:|
| Applications | 3 (+ 5 packages) |
| DB tables | **92** |
| Migrations | 73 |
| Web pages | 68 |
| Mobile screens | 32 |
| API route modules | 47 |
| `app.route` mounts | 48 |
| Route method registrations | 364 (unique public paths still ~200+) |
| Permission strings | 112 |
| Test files / `it(` blocks | 227 / 1070 |
| Job source files | 21 |
| Roles | 3 |

## What works (code-complete, runtime mostly unverified)

Leads (CRUD, import, assign, Meta/Google/portal ingest), calling + calling-data + reports, site visits, projects/units/bookings, WhatsApp blaster, tracking, TCF/incentives/leaderboard, admin settings.

## What is missing

Full HRMS, Exotel/call recordings/AI transcription, WATI/Gupshup, marketplace link, true multi-tenant switching, 2FA, dedicated staging (unclear).

## Top risks (Phase 0.1 adjusted)

Dual / overlapping job schedulers; wipe scripts; call talk-time OEM gaps; web middleware gaps (`/locations*`, `/calling-data`); privacy of GPS/call metadata; single production plane. **JWT-in-localStorage is outdated** — web JWT is HttpOnly; residual XSS is cookie session abuse, not localStorage token theft.

## Recommendation

Treat `docs/crm-audit/` (through file `30_`) as the baseline. Approve a staged P0/P1 backlog before any application changes. **Phase 0 and 0.1 did not modify application source code.**
