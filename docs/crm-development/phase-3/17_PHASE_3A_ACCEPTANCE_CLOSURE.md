# Phase 3A acceptance closure

Current recommendation: **PHASE 3A READY FOR CONDITIONAL DEVELOPMENT ACCEPTANCE**

Phase 3A is not marked accepted. Phase 3B and Phase 3C were not started.

The current security gate, role checks, and regression results are in `19_FINAL_SECURITY_AND_ACCEPTANCE_GATE.md`. Requirement status remains in `18_PRODUCT_REQUIREMENTS_COMPLETENESS.md`.

The sections below are the earlier closure. Where they say manager and agent sessions or screenshots were absent, the 2026-12-04 recovery supersedes that statement.

## Earlier closure

Recommendation at that time: **PHASE 3A ACCEPTANCE CANDIDATE WITH DOCUMENTED BLOCKERS**

## Completeness

The diff from `4e6acdc` to the closure commit is documentation plus one product change: duplicate create and phone update still return 409, and `details.existingLeadId` is added only when `canViewLead` is true.

The lead inbox, summary counts, search, filters, pagination, sorting, detail, timeline, notes, follow-ups, and site visits already existed. They were not rebuilt and were not restyled. The premium light and dark design direction was not applied to those screens.

## Duplicate rules

Commit `7bcb034` does not change `findLeadByPhone`, phone normalization, email matching, source handling, ownership, round-robin, or the 409 message. The update path still uses its existing phone comparison and only passes the existing id into the same error.

`canViewLead` gives an admin, and a manager with `leads:view`, the id because those roles can already open org leads in this single-tenant app. An agent receives the id only for a lead assigned to that agent. The body helper test covers the hidden and visible shapes. A live cross-team HTTP call was not run. No merge was added.

## Visual QA

Not run. Local PostgreSQL accepted a connection as the configured user, and `CREATE DATABASE propninja_phase3a_test` failed with `permission denied to create database`. The configured database name is `propninja`, which is not a disposable `*_dev`, `*_test`, or `*_ci` name. It was not seeded and was not opened in a browser, so real rows were not captured.

No screenshots were stored. Native mobile was not launched.

## Performance

1,000, 10,000, and 100,000 lead benchmarks were not run. No disposable database was available. No latency number is reported.

## Regression

| Command | Exit | Count |
|---------|------|-------|
| `pnpm --filter @propninja/api exec vitest run src/lib/duplicateLeadError.test.ts src/routes/leads.notes.contract.test.ts src/lib/leadPhone.test.ts src/lib/schedulerMode.test.ts src/lib/jobExecutionLock.test.ts src/lib/leadScoring.test.ts` | 0 | 41 passed |
| `pnpm --filter @propninja/types exec tsc --noEmit` | 0 | Pass |
| `pnpm --filter @propninja/db exec tsc --noEmit` | 0 | Pass |
| `pnpm --filter @propninja/api exec tsc --noEmit` | 0 | Pass |
| `pnpm --filter @propninja/web exec tsc --noEmit` | 0 | Pass |
| `pnpm --filter @propninja/mobile exec tsc --noEmit` | 0 | Pass |
| `pnpm lint` | 0 | 7 tasks. Web reported 44 existing warnings |

The full `pnpm test` suite was not run. Database safety wipe and seed were not run. No schema change was made.

## Future policies recorded, not built

Phase 3B and Phase 3C operational rules are in the decision register for later batches. Exception storage and the verified-contact event list are still open, and no schema is approved.
