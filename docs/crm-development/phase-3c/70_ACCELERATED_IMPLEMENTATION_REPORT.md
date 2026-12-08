# Phase 3C accelerated implementation

Classification: PHASE 3C CONDITIONALLY ACCEPTED — PHASE 4 READY

Starting SHA: `30be6a701bdc0c7ff240caa748058119f90d0cfc`
Branch: `phase-3c-accelerated-implementation`
Candidate SHA-256: `d6f1e5513777525ebdd919e69090635397ec0e457cf5e2ae0860aeccdf9d04df`
Migration hash: `254f9dc620e40bb91832f155671db7ad8233e94be5d1e5a9c1caaeb407a4e950`

Production, staging, remote push, merge, and EAS were not used. Phase 4 is not implemented.

## Closure

Migration 0075 is applied. On `propninja_phase3c_migration_test` the stored hash matches the file (`437d17c4aa1b5903f422944cb036768bc57f8be3d25a28b0bfc179a6e542fbe5`) and the guard includes `NEW.notification_delivered_at IS NULL` on the retry-clear check. Migration 0074 hash is unchanged. The same two migrations were applied to isolated `propninja_phase3a_test` so the current API can run there. Neither migration file was rewritten.

Missing-manager recovery delivers one internal notice, clears the retry, and a second delivery is rejected. The delivery transaction rolls back when the update fails the check. Runtime coverage of reporting-manager-first, general-manager fallback, contact, reassignment, disable, and two evaluators passed (16 tests). Schema groups 1–28 and 41–71 passed after 0075. Candidate items 29–40 are the earlier matrix topics already covered by those groups, the migration-failure test, the Phase 3B suite, and the existing formula tests.

Phase 3B follow-up tests: 32 passed. Phase 3A integration, endpoint coverage, last-admin, and user-management tests: 88 passed after 0074 and 0075 were present and the seed admin was the only active admin. Portal ingest stores the canonical source `99 Acres`.

Browser, same-origin session: admin enabled and then disabled the schedule; Tuesday–Sunday, 10:00–19:00, Monday omitted; breach history and missing-manager review rendered. Manager saw the admin-only note and an empty breach list, with no schedule controls. The sales executive opened an assigned lead, used Call, and opened Log a call. The dialog says a web entry stays unverified and a typed duration does not prove a person answered.

Phase 4 can reuse the lead detail page, the manual call dialog, the escalation settings and breach list, `personalSimCallingService`, the mobile lead screen and personal-SIM dial helper, and the follow-up panel. Those stay as they are.

Physical Android validation is still a release check. The web production compile succeeded. The standalone file copy then failed with Windows `EPERM` while creating symlinks. That does not change the compiled application.

## Missing-manager blocker

The conflict is a database trigger defect relative to D-3C-10. It is not incorrect service sequencing.

The evaluation check already allows an unresolved delivered row with `notification_retry_at` null. The only update that reaches that row must clear the retry. `lead_assignment_escalations_guard` in applied migration 0074 rejects that update whenever the schedule is enabled and `resolved_at` is null, without looking at `notification_delivered_at`.

Failing condition:

```sql
IF OLD.notification_retry_at IS NOT NULL
   AND NEW.notification_retry_at IS NULL
   AND NEW.resolved_at IS NULL
   AND schedule_enabled = true THEN
  RAISE EXCEPTION 'recovery retry cannot be cleared while escalation is enabled';
END IF;
```

Live result on `127.0.0.1:5434/propninja_phase3c_migration_test`: SQLSTATE `P0001`, message `recovery retry cannot be cleared while escalation is enabled`. The transaction rolled back. Disabling the trigger was not attempted. Migration 0074 was not edited.

The service keeps the schema-safe refusal: when a manager appears on an unresolved missing-manager row, it advances `notification_retry_at` and does not insert a notice. Removing that refusal before the trigger changes would abort the evaluation transaction.

Proposed migration `packages/db/migrations/0075_missing_manager_recovery_delivery.sql` replaces the function and adds `AND NEW.notification_delivered_at IS NULL` to that condition. Clearing a retry with no notice, while unresolved and enabled, still fails. The file is not in the Drizzle journal and was not applied.

`packages/db/src/personalSim.missingManagerDelivery.test.ts` was run after an identity check (database, `127.0.0.1`, port 5434, role `propninja_test_runner`, not superuser, no CREATEDB). Clearing a retry with no notice failed with `P0001` (passed). The delivery assertion failed with `recovery retry cannot be cleared while escalation is enabled`. That assertion stays red until 0075 is approved and applied.

After approval, the service early return must be removed, and the delivery update must not rewrite `escalated_at` or `missing_manager_at` when they are already set.

## Regression suites this pass

API unit tests, excluding PostgreSQL, seed, and portal webhook files: 702 passed, 97 skipped, 3 failed in `leadService.counts.test.ts`. Those three expect one select and no `needsFollowUpReview` bucket. They are outside this trigger. Phase 3B PostgreSQL tests skipped because `DATABASE_URL` was the phase 3C database, not `propninja_phase3a_test`.

Web unit tests: 90 passed, 1 failed. `LeadDetailPage` finds two `qualified` chips. That page was not part of this trigger correction.

Formula, rank, call-outcome, duplicate, phone, age-out, and rate-limit unit tests: 48 passed.

Not run: full monorepo, production builds, web TypeScript, mobile TypeScript, physical Android, and a new browser pass. Ports 3014 and 3018 were left stopped.

## Database safety

Re-checked before the runtime suite and again before the browser seed:

- Database `propninja_phase3c_migration_test`
- Address `127.0.0.1`, port `5434`
- Role and owner `propninja_test_runner`
- Not a superuser, no CREATEDB
- Migration 0074 hash matches the applied file
- Ports 5432 and 5433 were not used
- 0074 SQL and its hash were not rewritten

Synthetic users and one browser lead were inserted in that database. No production credentials were used.

## Acceptance gates

| Gate | Result |
| --- | --- |
| 1 Schema and migration | Previously passed. Not re-run. 0074 was not changed, so that evidence still stands. |
| 2 PostgreSQL integrity and concurrency | Prior 25 schema tests were not re-run. This batch proved concurrent session creation and two evaluators delivering one notice. |
| 3 Backend service runtime | 12 passed, 1 failed. The failure is the unresolved missing-manager delivery. |
| 4 Escalation engine runtime | Timers, late and timely contact, general-manager fallback, disable/re-enable, and two workers ran against PostgreSQL. Missing-manager delivery did not. |
| 5 Web and mobile integration | Partial. See below. Physical Android was not run. |
| 6 Integrated regression | Not run, except the focused unit tests listed below. |
| 7 Security and privacy | Reviewed. No approved-schema defect was patched beyond server-clock handling. The missing-manager conflict remains. |

## Backend runtime

`personalSim.runtime.pg.test.ts` against the disposable database: 12 passed, 1 failed.

Passed behavior includes session creation without a call record, calling while escalation is disabled, one/two/three-second evidence, zero duration and technical failure, replay, a start outside the initiation window, a four-hour duration, manual Level 0 logs, a deleted operational row that does not reopen the slot, a frozen Tuesday 09:00 deadline at 10:30, late notice to the reporting manager, a second evaluation that does not add a notice, timely contact with no breach, unassignment, archive, reassignment that does not notify the new owner, seven-day expiry not firing early, route authorization, concurrent session creates, general-manager fallback, and previous-episode evidence with no operational call.

Failed: after a missing manager is stored, assigning a reporting manager and evaluating again leaves `escalation_manager_id` null. The service refuses the write. The approved trigger raises `recovery retry cannot be cleared while escalation is enabled` when an unresolved row tries to clear `notification_retry_at`. The check constraint allows a delivered unresolved row, but the update trigger blocks that transition. Migration 0074 was not edited.

## Scheduler

The personal-SIM job stays on the existing exclusive runner, in the overlap set with the three-day SLA job, and not on a second scheduler. `SCHEDULER_MODE=disabled` starts neither legacy nor BullMQ copies. The browser API was started with schedulers disabled. No external push, WhatsApp, SMS, or email was sent.

Working-time examples in `personalSimSchedule.test.ts` passed, including Tuesday 09:00 to 10:30, Tuesday 18:45 to Wednesday 10:15, Sunday 18:50 to Tuesday 10:20, Sunday 19:00 to Tuesday 10:30, and Monday 12:00 to Tuesday 10:30.

## Web browser

Isolated API `http://127.0.0.1:3014` used the phase 3C database. Isolated web `http://127.0.0.1:3018` pointed at that API. Schedulers were disabled.

An admin login returned 200 and the dashboard rendered. The escalation page shows the Kolkata schedule, the thirty-minute deadline, breach history, and missing-manager review. Light and dark screenshots were captured, plus a 390-wide viewport. The admin hour and day controls did not appear because the page's later schedule request returned 401. A credentialed fetch of `GET /api/escalations/schedule` in the same browser returned 200 for that admin. Save, disable, manager review, and the sales-executive lead page were not completed in the browser. The Hono route tests did reject a manager schedule change, an agent breach list, and opening time that is not before closing time.

## Mobile

Android session creation is wired from the lead and today screens through `openPersonalSimSession`. Evidence is submitted only for one outgoing row with a call-log id and the explicit session id. That path does not also call `logCall`. iOS `openPersonalSimSession` returns null. Jest covered the native outgoing reader, permission denial, zero duration, ambiguous and missing rows, the iOS null session, and the session evidence submission. Those tests passed after the call-log id assertion was updated.

Physical Android validation was not performed. These Jest tests are not device validation.

## Scenario coverage out of 71

The prior 25 PostgreSQL tests in `packages/db/src/personalSim.pg.test.ts` group matrix scenarios 1–28 and candidate tests 41–71. They passed in `3ba7f74` and were not re-run. This batch did not change 0074, so that earlier evidence is still the schema evidence. It is not a new execution.

This batch executed service coverage for timely contact, late contact, notice before a second evaluation, general-manager fallback, disable and re-enable of the retry, previous-episode evidence, one operational row, legacy Level 0, deleted-call slot, destination normalization, window and duration bounds, and concurrent session creation.

Not executed this batch, so not passed here: exact `due_at` equality through the service, two-worker races beyond the schedule lock, concurrent evidence versus the scheduler, a batch larger than the due page, round-robin, bulk assignment, import, calling-data conversion, NA pool, portal, Meta, employee deletion, A-to-B-to-A as a full service sequence, and the migration failure tests (already obtained earlier, not repeated).

## Tests this batch

| Suite | Result |
| --- | --- |
| `personalSim.runtime.pg.test.ts` | 12 passed, 1 failed |
| `personalSimSchedule.test.ts` | 6 passed |
| `schedulerMode.test.ts` | 8 passed |
| Mobile call-log, dial, and auto-log Jest | Passed after the call-log id expectation was aligned |
| API `tsc --noEmit` | Passed |
| Biome on the touched Phase 3C files | Passed, 10 files |

Not executed: Phase 3A, Phase 3B including PostgreSQL concurrency, authentication suite, rate limiting, round-robin, duplicate leads, assignment history, follow-up exceptions, site visits, three-day SLA suite, call statistics, TCF, incentives, leaderboards, notification suite, full API, full web, full mobile, full monorepo, web TypeScript, mobile TypeScript, and production builds. The full suite was not started because the shell still had the phase 3C database URL and those suites must not write to it.

## Security

Reviewed the new session, evidence, escalation, and notification path. Server receipt is `clock_timestamp()` after the row locks, not the client timestamp. Evidence replay returns the existing row. Previous-episode evidence stays ineligible. Operational calls require the explicit session and do not reopen after the linked row is deleted. Notifications are inserted directly and are internal. No external provider call was added. Cross-organization and wrong-actor session use is rejected by the service tests that ran. The unresolved missing-manager delivery remains the schema conflict above, not a silent success.

## Remaining release blockers

- Physical Android validation was not performed.
- The web standalone copy cannot create symlinks in this Windows session (`EPERM`). The Next.js compile itself succeeded.
- Production, staging, remote push, and deployment are not authorized.
- Phase 4 is ready to start and is not implemented.
