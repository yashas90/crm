# Phase 4A implementation

## Result

PHASE 4A COMPLETE — CONDITIONAL LOCAL ACCEPTANCE — READY FOR PHASE 5

Branch `phase-4a-individual-target-management`. Starting HEAD `9ffb7c1b8780a595dcdf0b3238b5827c418fe58c`. Acceptance commit `1fbd93655e690e944fa84100db71ef6dcd4bb68d`. Phase 5 and Phase 9 were not started. Nothing was pushed, merged, or deployed.

43 scenarios passed. Scenario 22 passed its Phase 4A portion and keeps the approved Phase 7 deferral. Scenario 37 has deterministic component proof and no live midnight runtime. None failed. None remain unexecuted.

## Database

Migration `packages/db/migrations/0076_individual_target_versions.sql` was not modified, regenerated, rolled back, or reapplied. SHA-256 remains `6991480acdd084035e21c5e491c86b02ea06b33989c3863cc4f285a813687068`. Journal `created_at` `1780632546764` still stores that hash.

Identity checked before the new fixtures: database `propninja_phase4a_test`, address `127.0.0.1`, port `5434`, user `propninja_test_runner`, `rolsuper` false, `rolcreatedb` false. Ports 5432 and 5433 were not used. Historical rows that the public insert cannot create were staged inside rolled-back or committed transactions with `agent_target_versions_guard` and `agent_target_versions_commit` paused, then both triggers were enabled again. The suite’s final check saw `agent_target_versions_guard` enabled (`tgenabled = O`). Existing version history was kept.

`propninja_phase4a_atomicity_test` and `propninja_phase4a_rollback_test` were not used again. Scenarios 27, 44, and 45 remain the earlier proofs on those databases.

## What shipped in this closure

Real PostgreSQL fixtures now call `resolveEmployeeTargets`, `loadWorkspaceTargets`, `saveTargetRevision`, `assertTargetActor`, and `submitPersonalSimEvidence`. Mobile formats the same workspace payload and does not calculate achievements. Personal SIM calling is unchanged.

## Browser

Playwright on `http://127.0.0.1:3010` with API `http://127.0.0.1:3012`. No `data-cursor-ref` attribute was present. The sign-in button kept `inline-flex` and `w-full`. The save button kept `inline-flex`. No hydration error was recorded.

- Admin replaced Agent One’s pending daily target. History showed voided `daily from 2026-12-09 until 2026-12-09` rows and one `daily from 2026-12-09 open` row.
- Manager options were only Demo Manager and Agent Two.
- Agent One saw “You can view targets from the workspace.”, no Save button, and no edit link. The daily attempts row was `Not set` with actual `0`. Booking achievement said unavailable. The Monday sentence was absent on this Tuesday session, which matches `mandatoryDailyAssessment = true`.

The isolated web and API processes were stopped after this pass. PostgreSQL was left running.

## Acceptance scenarios

| ID | Result | Evidence |
| --- | --- | --- |
| 1 | Passed | Earlier apply left `agent_targets` unchanged. Not repeated. |
| 2 | Passed | Earlier apply inserted no preset. `daily_call_target` still has no default. |
| 3 | Passed | Earlier independent daily insert. |
| 4 | Passed | Earlier independent daily and monthly effective dates. |
| 5 | Passed | Earlier Tuesday boundary. Current rows remain future-dated. |
| 6 | Passed | `agent_target_next_working_day('2026-12-13')` is `2026-12-15`. Function proof, not a Sunday insert. |
| 7 | Passed | `agent_target_next_working_day('2026-12-14')` is `2026-12-15`. |
| 8 | Passed | December monthly boundary is `2027-01-01` from the earlier function check. |
| 9 | Passed | `date_trunc` of 31 January 2026 is `2026-02-01` from the earlier function check. |
| 10 | Passed | Playwright replace left one open daily row and voided the prior pending rows. |
| 11 | Passed | Earlier concurrent first inserts: one commit and one rejection. |
| 12 | Passed | Second open insert and a staged closed range `2026-12-01` to `2026-12-20` both returned SQLSTATE `23P01`. |
| 13 | Passed | Earlier numeric-column update returned `P0001`. |
| 14 | Passed | Staged `effective_on` of today, then void, raised “a started target version cannot be voided”. |
| 15 | Passed | Staged started row closed to today raised “target close date must be the next approved boundary”. |
| 16 | Passed | Earlier user delete left the version. Repeated by scenario 42. |
| 17 | Passed | Earlier agent read/write auth test. Playwright agent had no editor. |
| 18 | Passed | Playwright manager list excluded Agent One. Earlier direct API 403 remains. |
| 19 | Passed | Service save stored `org_id` `00000000-0000-0000-0000-0000000000aa` and `created_by` of the session admin. `assertTargetActor` rejected the other organization. |
| 20 | Passed | Production evidence writer stored a 2-second outgoing attempt and a `zero_duration` attempt. Attempts were 2. Talk was 0. Zero duration created no `call_records` row. Three escalation rows stayed unresolved. |
| 21 | Passed | Technical failure, previous episode, replayed call log, incoming direction, and manual `web-manual` rows did not increase attempts. Incoming failed `device_call_evidence_direction_check`. |
| 22 | Passed for Phase 4A; Phase 7 deferral | Monthly booking target `4` was saved. Current achievement was `unavailable`, actual `null`, percent `null`, including while a won lead was assigned to that employee. Reassignment and cancellation fixtures were not staged. Confirmed-booking owner history remains deferred. |
| 23 | Passed | Approved collected 50% of 1000 recognized as 500. Approved raised 8000 and pending collected 7000 were excluded. A lead `estimated_value` of 999999 was not used. |
| 24 | Passed | Covering null beat legacy 11 and stayed unconfigured. Explicit 0 stayed `explicit_zero` at 0%. Legacy-only stayed 11. No version and no legacy stayed null. |
| 25 | Passed | `loadWorkspaceTargets` for `2026-12-14` returned actual 1 and `mandatoryDailyAssessment` false. `2026-12-13` stayed mandatory. |
| 26 | Passed | Incentive math 7 tests, TCF form 4 tests, and leaderboard filters passed. A 2-second answered manual row added no talk; a 10-second answered row added 10 seconds. |
| 27 | Passed | Earlier atomicity rollback. Not repeated. |
| 28 | Passed | Earlier past `superseded_on` insert rejected. |
| 29 | Passed | Earlier void-shaped insert rejected. |
| 30 | Passed | Earlier `id` update rejected. |
| 31 | Passed | Earlier concurrent empty-scope inserts. |
| 32 | Passed | Earlier pending-replacement race. |
| 33 | Passed | Earlier different-employee and different-scope commits. |
| 34 | Passed | Close to `2099-01-01` raised “target close date must be the next approved boundary”. The open row stayed open. |
| 35 | Passed | Earlier void without a successor rolled back. |
| 36 | Passed | Void plus an insert dated `2099-01-01` rolled back. `superseded_on` stayed null. |
| 37 | Partial | `pg_advisory_xact_lock` occurs before `clock_timestamp` in `agent_target_versions_guard`. A close that is not the live boundary is rejected. The server clock was not changed, so a lock wait crossing IST midnight was not executed. |
| 38 | Passed | Earlier `DELETE` and `TRUNCATE` rejection. Scenario 42 again left the version after the user was deleted. |
| 39 | Passed | Insert for a deleted user raised the employee error. |
| 40 | Passed | Version for an employee in another organization raised “target employee is not in the organization”. |
| 41 | Passed | `created_by` from another organization raised “target actor is not in the organization”. The service stored the session admin. |
| 42 | Passed | Delete-before-insert failed the employee check. A delete that blocked for more than 500ms on `FOR SHARE` completed only after the insert, and the version remained. |
| 43 | Passed | Earlier `NaN` check rejection. Null and zero were accepted by scenario 24. |
| 44 | Passed | Earlier non-empty rollback refusal. Not repeated. |
| 45 | Passed | Earlier empty-history rollback. Not repeated. |

## Other checks

Acceptance file: 12 passed on `propninja_phase4a_test`.

Mobile: `tsc --noEmit` passed. Jest 6 passed for payload mapping, daily and monthly targets, pending dates, unconfigured, explicit zero, unavailable bookings, Monday, loading, and error.

API regression: 81 passed. 48 skipped. The skipped files are the Phase 3B and Phase 3C PostgreSQL suites, which still require their own databases and were not pointed at Phase 4A. Web TCF form: 4 passed. The token-blocklist refresh logged connection failures against `127.0.0.1:1` during unit tests; those tests still passed and did not open ports 5432 or 5433.

## Remaining limitations

Local acceptance has no material integrity, authorization, or metric blocker.

Documented test limitation: scenario 37 was not a live IST midnight lock-wait.

Approved deferral: confirmed-booking achievement stays unavailable until Phase 7. The monthly booking target remains configurable.

Production release blockers, unchanged: Windows standalone symlink `EPERM`, and physical Android validation. No device was run.
