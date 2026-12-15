# Known Issues & Pending Decisions

Synced with Phase 0.1 errata. Prefer this list for active engineering; full risk register: `docs/crm-audit/21_RISK_REGISTER.md`.

## Active defects / gaps

| ID | Issue | Severity | Notes |
|----|-------|----------|-------|
| KI-01 | Dual / overlapping job schedulers | Mitigated | Phase 1B ownership plan. Phase 1C: Redis and Postgres share one dedicated transaction advisory lock. Durable outbox still deferred |
| KI-02 | Web middleware omits `/locations*`, `/calling-data` | Fixed | Phase 1B prefixes; **Phase 1C runtime verified** (401/403/200 matrix) |
| KI-03 | Wipe/seed against tunneled prod if misnamed disposable DB | Mitigated | Fail-closed: disposable name + live identity; cloud/prod never overridable |
| KI-03b | `reset-admin` can target any DATABASE_URL | Medium | Requires `CONFIRM_RESET_ADMIN=yes`; not disposable-bound |
| KI-04 | Call talk-time OEM variance | High | Prior fixes shipped; residual device risk |
| KI-05 | Mobile `.env` may point at remote API | Medium | Operator hygiene; do not auto-start mobile |
| KI-06 | Docs drift (`ALLOW_DEMO_AUTH` / CLAUDE) | Low | P1-3 |
| KI-07 | No dedicated staging clarity | Mitigated | Phase 1C: disposable DB + `docker-compose.phase1c.yml` (Docker not installed on workstation) |
| KI-08 | Full `pnpm check:ci` not re-proven on Node 22 workstation | Low | CI uses Node 20; `verify-engineering.yml` prepared |
| KI-09 | Repo-wide CRLF / mobile android Biome lint | Fixed | Phase 1C: ignore Expo `android`/`ios` trees; `pnpm lint` exit 0 |
| KI-10 | Windows `next build` standalone symlink `EPERM` | Medium | Still blocked locally; Linux CI workflow prepared (needs push) |
| KI-11 | Unsigned portal/webhook ingest in local dev without secret | Low | Deferred; signature verification preserved when secrets configured |
| KI-12 | Refresh endpoint has no dedicated rate limit | Medium | Existing gap. Do not invent a threshold. Production release blocker |
| KI-13 | Qualified-lead exception reason has no durable column | Isolated only | Migration 0073 stores the reason on `propninja_phase3a_test`. Phase 3B local acceptance does not change production. Do not store the reason in notes |
| KI-14 | Secondary finance, settings, and admin page bodies still use the previous layout inside the new shell | Low | Deferred for the 11 Dec 2026 release. Pages stay functional. Do not treat this as a workflow defect. Primary workspaces are the command centre, sales day, lead inbox, customer record, pipeline, visits, and bookings |
| KI-15 | Resend monthly sending quota exceeded (`monthly_quota_exceeded`) | Medium | Recorded 11 Dec 2026. Existing Resend configuration stays unchanged. Do not buy credits or add another provider for this release. Password-reset email and scheduled report email cannot be delivered until the quota is resolved separately. Security-alert rows are still stored. Login, leads, calling, visits, bookings, and finance do not depend on email |

## Closed / superseded

| ID | Issue | Resolution |
|----|-------|------------|
| KI-S1 | JWT in localStorage (web) | **Superseded** — HttpOnly cookies (Phase 0.1 verified) |
| KI-S2 | Types package tsc failure | Fixed Phase 1A (`exports.test.ts` Lead fields) |
| KI-S3 | Mobile tsc / db CRLF lint | Fixed Phase 1A |

## Pending management decisions

- Personal-SIM call sessions cannot be opened for a raw Data Centre contact without a schema change. `call_attempt_sessions.lead_id` and `assignment_episode_id` are NOT NULL, and the guard trigger requires an assigned lead. Employees keep using the existing system dialer plus outcome save. Do not create a temporary lead. Proposed additive change, not applied: allow a nullable `contact_pool_id` with a check that exactly one of `lead_id` or `contact_pool_id` is set, drop the two NOT NULL constraints, and replace `call_attempt_sessions_guard` so it authorizes either an assigned lead or an active `agent_calling_data` row owned by the actor. Replacing that guard is a behavior change to an applied security trigger, so it stays unapplied.
- Approve Phase 1C acceptance / authorize push for `Engineering Verification` CI
- Approve durable outbox schema (see `phase-1c/06_DURABLE_OUTBOX_DECISION.md`)
- Optional Docker Desktop for compose staging parity
- Whether to commit `docs/crm-audit/` + `docs/crm-development/` to `main`
- Product: HRMS / Exotel / recordings / marketplace (out of 1A–1C)
- **Phase 2:** answer `phase-2/19_MANAGEMENT_QUESTIONNAIRE.md` / `phase-2/16_BUSINESS_DECISION_REGISTER.md` before implementation
- **Phase 2.1:** consolidated baseline merges lock commits `9843ca3` / `e71ed77`. First lead batch still needs D-LEAD-01, D-LEAD-03, D-LEAD-08 (or an explicit no-new-rules scope). See `phase-2.1/04_PRODUCT_IMPLEMENTATION_DECISIONS.md`.
- **Product roadmap:** eleven modules registered. HRMS, payroll, and Exotel are out of the current roadmap. Proposed decisions are not approved. See `product-roadmap/`.
