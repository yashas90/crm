# Known Issues & Pending Decisions

Synced with Phase 0.1 errata. Prefer this list for active engineering; full risk register: `docs/crm-audit/21_RISK_REGISTER.md`.

## Active defects / gaps

| ID | Issue | Severity | Notes |
|----|-------|----------|-------|
| KI-01 | Dual / overlapping job schedulers | Mitigated | Phase 1B: `SCHEDULER_MODE` ownership plan + `runExclusiveJob` locks (Redis / Postgres advisory). Durable outbox and Railway env choice deferred |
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

## Closed / superseded

| ID | Issue | Resolution |
|----|-------|------------|
| KI-S1 | JWT in localStorage (web) | **Superseded** — HttpOnly cookies (Phase 0.1 verified) |
| KI-S2 | Types package tsc failure | Fixed Phase 1A (`exports.test.ts` Lead fields) |
| KI-S3 | Mobile tsc / db CRLF lint | Fixed Phase 1A |

## Pending management decisions

- Approve Phase 1C acceptance / authorize push for `Engineering Verification` CI
- Approve durable outbox schema (see `phase-1c/06_DURABLE_OUTBOX_DECISION.md`)
- Optional Docker Desktop for compose staging parity
- Whether to commit `docs/crm-audit/` + `docs/crm-development/` to `main`
- Product: HRMS / Exotel / recordings / marketplace (out of 1A–1C)
- **Phase 2:** answer `phase-2/19_MANAGEMENT_QUESTIONNAIRE.md` / `phase-2/16_BUSINESS_DECISION_REGISTER.md` before implementation
