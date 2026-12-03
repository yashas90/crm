# Known Issues & Pending Decisions

Synced with Phase 0.1 errata. Prefer this list for active engineering; full risk register: `docs/crm-audit/21_RISK_REGISTER.md`.

## Active defects / gaps

| ID | Issue | Severity | Notes |
|----|-------|----------|-------|
| KI-01 | Dual / overlapping job schedulers | High | Deferred past 1A (P0-2) |
| KI-02 | Web middleware omits `/locations*`, `/calling-data` | Medium | P0-3 — not fixed in 1A (security hardening phase) |
| KI-03 | Wipe/seed against tunneled prod if misnamed disposable DB | Mitigated | Fail-closed: disposable name + live identity; cloud/prod never overridable |
| KI-03b | `reset-admin` can target any DATABASE_URL | Medium | Requires `CONFIRM_RESET_ADMIN=yes`; not disposable-bound |
| KI-04 | Call talk-time OEM variance | High | Prior fixes shipped; residual device risk |
| KI-05 | Mobile `.env` may point at remote API | Medium | Operator hygiene; do not auto-start mobile |
| KI-06 | Docs drift (`ALLOW_DEMO_AUTH` / CLAUDE) | Low | P1-3 |
| KI-07 | No dedicated staging clarity | Medium | P1-4 |
| KI-08 | Full `pnpm check:ci` not re-proven on Node 22 workstation | Low | CI uses Node 20 + migrate/seed |

## Closed / superseded

| ID | Issue | Resolution |
|----|-------|------------|
| KI-S1 | JWT in localStorage (web) | **Superseded** — HttpOnly cookies (Phase 0.1 verified) |
| KI-S2 | Types package tsc failure | Fixed Phase 1A (`exports.test.ts` Lead fields) |
| KI-S3 | Mobile tsc / db CRLF lint | Fixed Phase 1A |

## Pending management decisions

- Approve scheduler single-runner redesign
- Approve middleware prefix fix (may be Phase 1B security)
- Staging environment investment
- Whether to commit `docs/crm-audit/` + `docs/crm-development/` to `main`
- Product: HRMS / Exotel / recordings / marketplace (explicitly out of 1A)
