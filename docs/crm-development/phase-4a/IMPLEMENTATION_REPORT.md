# Phase 4A implementation

## Result

PHASE 4A IMPLEMENTED — ACCEPTANCE BLOCKERS REMAIN

Branch `phase-4a-individual-target-management` from `57a4d728d25f31a967a32e701e3e83a6fecf2bbf`. Phase 5 and Phase 9 were not started. Nothing was pushed, merged, or deployed.

## Database

Migration `packages/db/migrations/0076_individual_target_versions.sql` SHA-256 `6991480acdd084035e21c5e491c86b02ea06b33989c3863cc4f285a813687068`. Journal `created_at` `1780632546764`. Applied only to `propninja_phase4a_test` on `127.0.0.1:5434` as `propninja_test_runner` (`rolsuper` false, `rolcreatedb` false). The apply left `agent_targets` unchanged and inserted no preset rows. Column `daily_call_target` has no default.

`propninja_phase4a_atomicity_test` rolled back a forced failure and kept no 0076 objects. `propninja_phase4a_rollback_test` refused rollback when a later tracking row existed, then dropped only 0076 from an empty history table. The main test database now has version history, so rollback there is fix-forward only. Phase 3A and Phase 3C databases were not modified.

## What shipped

Individual daily and monthly target versions, advisory-lock revision service, effective-date resolver, preset button with explicit save, and workspace achievement display. Booking achievement stays unavailable. Agents can read only their own targets. Managers are limited to `listDashboardTeamUserIds`. Admins can configure any employee. Monetary targets reject non-finite and over-precise values before insert. `NaN` revenue is rejected by `agent_target_versions_target_revenue_check`.

## Browser

Isolated web `http://127.0.0.1:3010` and API `http://127.0.0.1:3012`.

- Admin saved the daily preset for Agent One, replaced that pending row (voided `2026-12-09` plus a new open row), and submitted the monthly preset (visits 20, bookings 4, revenue 500000.00). Current values stayed unset because the versions are future.
- Manager list contained only Demo Manager and Agent Two after Agent Two was given that reporting line. Agent One returned 403 for read and write. Saving Agent Two created an open daily revision from `2026-12-09`. Team workspace showed team actuals, pending date, and unavailable bookings.
- Agent One workspace showed own actuals (talk 796 seconds, monthly calls 36, attempts 0), pending dates, and unavailable bookings. Settings offered no editor. Another employee's current target returned 403. A target write returned 403.
- Desktop light and a 390px dark layout were checked. The shared button now passes `className` through `cn`. The dev overlay that remained cited `data-cursor-ref` on the workspace heading, which this browser injects before hydration.

Physical Android was not run. No external notification was sent.

## Acceptance scenarios

Runtime pass: 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 16, 17, 18, 27, 28, 29, 30, 31, 32, 33, 35, 38, 39, 43, 44, 45. Count 28.

6, 7, and 9 were PostgreSQL function results, not inserts made on those calendar days. 27, 44, and 45 were proved on the disposable atomicity and rollback databases earlier in this batch.

Partial: 12, 22, 25, 26, 36, 37, 41, 42. Count 8. A second open insert was rejected and one open row remained; a historical closed overlap was not staged. Booking achievement rendered unavailable, without reassignment or cancellation fixtures. Monday assessment was not executed because the session date was Tuesday. Incentive math and TCF form tests passed; the answered-call filter was not re-run. The advisory lock is acquired before `clock_timestamp` in the trigger source; an IST midnight during a lock wait was not simulated.

Not executed as runtime fixtures: 14, 15, 19, 20, 21, 23, 24, 34, 40. Count 9. Started-row void and close need a version that has already become effective. Evidence, exclusion, legacy-null, and cross-organization actor rows were not inserted.

## Other checks

API unit tests: 42 passed (`targetCalendar`, target auth, incentive math, morning brief, leaderboard, revenue pipeline). PostgreSQL file: 3 passed. Web TCF form: 4 passed. Biome check of 11 touched files: clean. API `tsc --noEmit`, web `tsc --noEmit`, and `packages/db` `tsc --noEmit` passed. `next build` compiled, typechecked, and generated 70 pages, then failed while copying the standalone trace: Windows `EPERM` symlink. That is the existing standalone packaging limit, not a TypeScript failure.

Mobile has no workspace target test. Jest and a device were not run. The home screen reads the same API payload and does not calculate achievements locally.

## Blockers before Phase 5

- Nine acceptance scenarios have no runtime fixture, and eight are only partial.
- Confirmed-booking achievement still waits on a Phase 7 immutable sales-owner snapshot.
- Web standalone output cannot be packaged on this Windows host because symlink creation is denied.
- Physical Android was not validated.
