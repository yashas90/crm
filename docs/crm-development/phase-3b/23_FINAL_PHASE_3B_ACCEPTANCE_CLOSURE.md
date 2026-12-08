# Phase 3B acceptance closure

Classification: **PHASE 3B CONDITIONALLY ACCEPTED FOR LOCAL DEVELOPMENT**

Evidence: `25_PHASE_3B_FINAL_VERIFICATION_REPORT.md`.

Accepted baseline: `f9b4c65c2c50e0b6db280627f692dcf7c5ce33ab` on `phase-3b-follow-up-management`. Parent: `ccfb858ce1fa625e0d2ccf3bd78a07016248c789`. Migration candidate `839fda2db57bdf741877328ad03cf94d9bb1f2b6` is an ancestor. The implemented file is `packages/db/migrations/0073_lead_follow_up_exceptions.sql`.

Management authorized conditional development acceptance on 2026-12-08. This is not production acceptance.

## Accepted scope

- Operational `leads.assignment_episode_id`, including history-less rotation, same-user explicit assign, unchanged-owner patch, A to B to A, unassigned leads, lazy initialization, and ownership rollback.
- Follow-up exceptions for `qualified` and `negotiation`, with the approved reason, duration, resolution, and one-unresolved uniqueness checks.
- Next-action enforcement on create, entry, transition between the covered statuses, and follow-up completion.
- Web and mobile exception reason, duration, current state, and history already present in the baseline.

## Verification retained

The reconciliation suite was not rerun for this closure. The test names in `apps/api/src/services/followUpException.concurrency.pg.test.ts` cover A–Z, with P and Q in one test, plus concurrent round-robin allocation and the exception-row clock wait (27 tests). `followUpException.pg.test.ts` has the five constraint tests. The report records those runs as passed, plus the earlier five-package TypeScript check, monorepo lint, and signed-in administrator, manager, and agent sessions.

## Still closed out of this acceptance

Production release blockers remain open. They are listed in `10_REMAINING_BLOCKERS.md` and `product-roadmap/RELEASE_BLOCKERS.md`.

Production cutover of migration 0073 is not authorized. Old ownership writers must be drained before exception-enabled episode-aware writers become active. Do not backfill historical episode UUIDs.

Phase 3C product implementation is not part of this acceptance. Planning continues only under a separate authorization.
