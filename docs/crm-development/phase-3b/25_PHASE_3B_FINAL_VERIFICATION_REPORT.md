# Phase 3B final verification

Date: 2026-12-08.

Classification: **PHASE 3B CONDITIONALLY ACCEPTED FOR LOCAL DEVELOPMENT**

Management authorized this acceptance on 2026-12-08 after the reconciliation at `f9b4c65c2c50e0b6db280627f692dcf7c5ce33ab`. Parent: `ccfb858ce1fa625e0d2ccf3bd78a07016248c789`. Approved migration candidate: `839fda2db57bdf741877328ad03cf94d9bb1f2b6`, implemented as `packages/db/migrations/0073_lead_follow_up_exceptions.sql` on the isolated database only.

This is development acceptance. It is not production acceptance. The evidence sections below are unchanged. Production release blockers stay open. No further product source change is part of this acceptance.

## Checkpoint

- Starting HEAD: `5646b0958f206d7d99020fc53ef0424c95061f04`
- Branch: `phase-3b-follow-up-management`
- Isolated database: `propninja_phase3a_test` on `127.0.0.1:5434`
- API: `http://127.0.0.1:3012`, scheduler disabled
- Web: `http://127.0.0.1:3010`, heap 2048 MB
- Ports 5432 and 5433 were not used. Port 3000 was not stopped. No migration was regenerated.

## Concurrency A–Z

A–Z is 26 identifiers. They map to 25 tests in `followUpException.concurrency.pg.test.ts` because P and Q share one test. Two further tests in that file cover concurrent round-robin success and the exception-row clock wait. They are not extra scenario letters.

Reconciliation run on 2026-12-08, isolated database only: `followUpException.concurrency.pg.test.ts` 27 passed, `followUpException.pg.test.ts` 5 passed. Vitest exit 0. `pnpm --filter @propninja/api exec tsc --noEmit` exit 0. Earlier engineering counts in the table below were not re-run.

| Id | Test | Result | Evidence |
|----|------|--------|----------|
| A | A rejects the overlapping exception insert | Pass | Both callers insert. One unresolved row. Loser `EXCEPTION_ALREADY_ACTIVE`. Lock wait observed. The two callers are the same operation, so the start order is the same test |
| B | B allows one completion and rejects the duplicate timestamp | Pass | One completion. Loser `DUPLICATE_FOLLOW_UP`. Count increased by 1. Lock wait observed. Same operation either way |
| C | C closes an open exception when reassignment wins the lock | Pass | Both start orders, each with a lock wait. Old episode has no unresolved exception. Owner and episode move |
| D | D keeps a future follow-up and no effective exception | Pass | Both start orders, each with a lock wait. Future follow-up remains. No unresolved exception |
| E | E closes the exception when an eligible visit is scheduled | Pass | Both start orders, each with a lock wait. Visit closes or blocks the exception |
| F | F replaces one expired exception and rejects the second insert | Pass | One replacement. Second insert rejected. Lock wait observed. Both callers perform the same insert |
| G | G does not reopen a resolved exception when the visit is cancelled | Pass | Cancel-after-completion does not reopen. Both overlap orders: completion holding the lead lock, and cancel holding it. Each either commits one completion or returns `NEXT_ACTION_REQUIRED` with the count unchanged. Every exception row stays resolved |
| H | H rolls back a rejected duration without changing the lead | Pass | One transaction. Invalid duration leaves status, episode, and exception rows unchanged. No second order can commit a partial write |
| I | I treats an exception as expired when the lock wait crosses expires_at | Pass | Holder keeps the lead lock for 4.5 seconds, past a 2-second expiry. Waiter reads `clock_timestamp()` after that lock. Row closes as `expired`. One replacement remains. Lock wait observed |
| J | J keeps the original exception resolved across an A to B to A return | Pass | Ordered commits. A to B to A creates new episodes. The original exception stays `reassigned` |
| K | K rotates the episode when the same user is assigned again | Pass | One explicit assign. Same-user assign rotates the episode and closes the exception |
| L | L releases to the NA pool and rejects a later exception | Pass | Release then insert: owner and episode clear, insert is `EXCEPTION_ASSIGNMENT_EPISODE_INVALID`, actor `system`. Opposite start: insert holds the lead lock, release waits (`sawLock`), release still clears the owner, and no unresolved row remains |
| M | M reassigns through calling data and closes the exception | Pass | Reassign then inspect: `reassigned` / `user`. Opposite start: insert holds the lock, reassign waits. Destination owns the lead. The old episode has no unresolved exception |
| N | N records a system actor for NA-pool release | Pass | One release. Actor `system`, `resolved_by` null. The actor is chosen by the release path, not by interleaving |
| O | O archives the exception on soft delete | Pass | Delete then insert: `lead_archived` / `user`, later insert rejected. Opposite start: insert holds the lock, delete waits. `deleted_at` is set and no unresolved row remains |
| P | P and Q store the locked lead episode and organization | Pass | Combined with Q. Stored `assignment_episode_id` equals the locked lead. `createFollowUpException` has no client episode argument, so a caller cannot supply a different one |
| Q | P and Q store the locked lead episode and organization | Pass | Same test as P. Stored `org_id` is `SINGLE_TENANT_ORG_ID`. The function copies organization from the locked lead and has no client organization argument |
| R | R closes the exception when the lead leaves a covered status | Pass | Status exit then a later return: `status_changed`, and return without a next action is `NEXT_ACTION_REQUIRED`. Opposite start: insert holds the lock, status change waits. Status becomes `contacted` and no unresolved row remains |
| S | S does not consume the round-robin cursor when creation rolls back | Pass | Failed exception insert and duplicate phone leave `last_assigned_index` unchanged and leave no lead. One successful create advances the cursor from absent to 0. Rollback is this test. Concurrent success is the next test |
| T | T does not write assignment history for a history-less round trip | Pass | Ordered history-less A to B to A. No new `lead_assignments` rows. Three episode ids |
| U | U lazy-initializes one episode while the second session waits | Pass | Two sessions. One stored episode. Lock wait observed |
| V | V leaves an unassigned lead without an episode | Pass | Create without an owner, then a note. Episode stays null. A note does not allocate |
| W | W keeps the episode on an unchanged-owner patch | Pass | Explicit assign, then a patch that does not change the owner. Episode stays the assigned one |
| X | X restores the episode when an ownership transaction rolls back | Pass | Thrown ownership transaction restores owner, episode, history count, and the open exception |
| Y | Y reassigns a deleted user's lead onto a new episode | Pass | One delete. Lead moves to a new episode. User row is removed |
| Z | Z keeps history filters on the rows that were actually written | Pass | History-less assign does not change `assignedFrom` results that depend on written history rows |

H, J, K, N, T, V, W, X, and Y are one transaction or a fixed commit sequence. Swapping two callers cannot produce a second result. A, B, and F are the same operation from both sides. C, D, E, and G record a lock wait in both start orders. L, M, O, and R record the committed order and the opposite start order with a lock wait.

## Concurrent round-robin

`S does not consume the round-robin cursor when creation rolls back` passed. It proves rollback: a failed exception insert and a duplicate phone do not move `last_assigned_index` and do not leave a lead. It does not allocate two leads at once.

`concurrent round-robin allocations keep every cursor update` passed on the same run. Two `createLead` calls with `allocate: true` ran together against a round-robin rule sorted ahead of every other rule. The rule had two eligible assignees. Both leads were stored, the two assignees were each used once, `last_assigned_index` ended at 1, and neither lead had an exception row. The index formula is unchanged: no prior state starts at 0, and the next index is `(lastAssignedIndex + 1) % assignees.length`. A lost cursor update would have assigned the same person twice and left the index at 0.

## PostgreSQL constraints

Compared with the insert-result table in `15_FINAL_SCHEMA_APPROVAL_CANDIDATE.md`. All of these ran inside `rejects blank, whitespace, and over-long reasons and accepts a valid v ending` and `enforces whole-hour duration and resolution combinations`. Rejected rows raise `23514`. Accepted rows roll back after the insert, so the suite does not keep them.

| Case | Result |
|------|--------|
| Empty reason | Reject |
| Space only, tab only, newline only, vertical tab only | Reject |
| Carriage return only, form feed only | Reject |
| Leading and trailing space, tab, newline, and vertical tab | Reject |
| `v` and `Approved v` | Accept |
| 1000 non-space characters | Accept |
| 1001 characters | Reject |
| `resolved_at` set and `resolution_actor` null | Reject |
| `resolved_at` set and `resolution_reason` null | Reject |
| Actor `user` with `resolved_by` null | Reject |
| Actor `system` with `resolved_by` set | Reject |
| Actor `robot` | Reject |
| Resolution reason `nope` | Reject |
| `resolved_at` before `created_at` | Reject |
| Reason `expired` with `resolved_at` equal to `created_at`, before `expires_at` | Reject |
| `resolved_at` null while actor, `resolved_by`, and reason are set | Reject |
| Valid user resolution and valid system resolution | Accept, then rollback |
| 3599 ms and 90 minutes | Reject |
| 1 hour, 48 hours, and 168 hours | Accept, then rollback |
| 169 hours | Reject |

`allows one unresolved row and a replacement after close` passed. The partial unique index rejects a second unresolved row. A closed row can be followed by a new unresolved row.

The earlier report's reason test already covered empty, space, tab, newline, vertical tab, a leading space, `v`, 1000, and 1001. This reconciliation added trailing space, tab, newline, and vertical tab, leading tab, newline, and vertical tab, carriage return, form feed, and `Approved v`.

## Authoritative timestamp

`readAuthoritativeClock` selects `clock_timestamp()`. It is not `now()` and not `transaction_timestamp()`.

Expiry comparison and `created_at` / `expires_at` inside `createFollowUpException` use the clock taken after `lockLead` and `lockUnresolvedException`. Scenario I remains the lead-lock wait: the holder blocks the lead past `expires_at`, and the waiter still expires the row.

`follow-up completion reads clock_timestamp after the exception lock` passed. Another session held the unresolved exception row for 4.5 seconds, past a 2-second expiry, while the lead lock was free. Follow-up completion waited on that exception lock, then returned `NEXT_ACTION_REQUIRED`. The follow-up count stayed 0 and the exception stayed unresolved. A clock read taken before that wait would still have seen the exception as effective and would have completed the follow-up.

The same order, lead lock then unresolved-exception lock then `clock_timestamp()`, is used by lead update, follow-up update, assign, NA-pool release, soft delete, import reassignment, calling-data reassignment, user detach, and Meta assignment. Site-visit create reads the clock after the lead and exception locks and before the visit insert. Site-visit update also locks the visit row before the clock, then updates the visit. `createLead` may read a clock before calling `createFollowUpException`; that function locks again and reads a new clock for expiry, creation, and the future follow-up or visit check. The caller's timestamp is not the expiry decision.

Missed-visit marking still stamps `no_show` with the time captured before its lead locks. That write changes visit status. It does not decide exception expiry.

## Engineering

| Command | Exit | Count |
|---------|------|-------|
| `pnpm --filter @propninja/types exec tsc --noEmit` | 0 | after adding `assignmentEpisodeId` to the fixture |
| `pnpm --filter @propninja/db exec tsc --noEmit` | 0 | |
| `pnpm --filter @propninja/api exec tsc --noEmit` | 0 | |
| `pnpm --filter @propninja/web exec tsc --noEmit` | 0 | |
| `pnpm --filter @propninja/mobile exec tsc --noEmit` | 0 | |
| `pnpm lint` | 0 | 44 existing web warnings |
| Exception, constraint, route, and concurrency vitest | 0 | 54, then scenario G re-run after the overlap assertion |
| Assignment, visits, SLA, auth, rate limit, scheduler, Meta assignment | 0 | 70 after the assignment mock learned the lead lock |
| `packages/db` advisory lock unit | 0 | 1 |
| `scripts/assert-safe-database-target.test.mjs` | 0 | 21 |
| Web round-robin unit | 0 | 1 |
| Mobile `apiBaseUrl` Jest | 0 | 6 |

## Browser

Synthetic accounts on `http://127.0.0.1:3010`.

- Administrator: qualified lead, 36-hour exception, remaining time, then follow-up completion. The panel showed `Saved`, one completed follow-up, and `Closed · follow_up_scheduled (user)`. Light and dark screenshots were captured.
- Manager: opened another executive's negotiation lead, saw the 12-hour exception, and still had Assign. The review API returned 30 leads.
- Agent: opened the owned negotiation lead and its exception. The other lead rendered `Lead not found`. The history API returned `NOT_FOUND`.

Screenshots: `phase3b-admin-exception-light.png`, `phase3b-admin-exception-dark.png`, `phase3b-manager-exception.png`, `phase3b-agent-own-exception.png`. The embedded browser did not shrink to a phone width when device metrics were set. The follow-up panel itself is a single column.

## Reconciliation counts

| Command | Exit | Count |
|---------|------|-------|
| `followUpException.pg.test.ts` | 0 | 5 |
| `followUpException.concurrency.pg.test.ts` | 0 | 27, including 25 A–Z tests, one concurrent allocation test, and one exception-lock clock test |
| `pnpm --filter @propninja/api exec tsc --noEmit` | 0 | after moving the mutation clock to after the exception lock |

## Development blockers

None remain in this reconciliation. The omitted concurrent allocation, the missing constraint rows, the one-sided G/L/M/O/R orders, and the exception-row clock wait were executed on the isolated database. No mandatory database integrity or security case is listed as a production-only blocker.

## Production release blockers

These stay open:

- Native mobile runtime verification
- Responsive browser verification. Device metrics did not shrink the embedded canvas
- Linux standalone build
- Full monorepo regression suite
- 100,000-lead benchmark
- Production-like load testing
- Refresh rate-limit policy
- Live duplicate form verification
- Mixed-version ownership writer cutover: drain old writers, apply migration 0073, and deploy the episode-aware API together. Do not backfill episode ids

No remote push, merge, or deploy was performed. Phase 3C was not started. No new migration was added.

## Management acceptance

Accepted baseline: `f9b4c65c2c50e0b6db280627f692dcf7c5ce33ab` on `phase-3b-follow-up-management`. Working tree was clean at acceptance review. `ccfb858` is the parent. `839fda2` is an ancestor. Migration 0073 is the implemented candidate. No product source file is changed by the acceptance commit.

Accepted functionality: qualified and negotiation next-action enforcement, operational `assignment_episode_id`, follow-up exceptions, and the web and mobile exception panels already in that baseline.

Mandatory verification recorded in this file, and checked against the test names without a rerun:

- Identifiers A–Z: 26. P and Q share `P and Q store the locked lead episode and organization`.
- `followUpException.concurrency.pg.test.ts`: 27 passed, including concurrent round-robin allocation and the exception-row clock wait.
- `followUpException.pg.test.ts`: 5 passed, including the approved constraint cases.
- API TypeScript for the reconciliation passed. The earlier five-package TypeScript check and `pnpm lint` passed and were not repeated.
- Administrator, manager, and agent browser sessions are in the Browser section.
- Transactional allocation rollback is scenario S. Assignment history preservation is Z. History-less A to B to A is T. Same-user reassignment is K. User deletion is Y. Lazy initialization is U. Lead-lock expiry is I. Exception-lock expiry is `follow-up completion reads clock_timestamp after the exception lock`.
- No mandatory development blocker remained in the reconciliation.

Production release blockers that stay open: native mobile runtime, responsive browser verification, Linux standalone build, full monorepo regression, 100,000-lead benchmark, production-like load testing, refresh rate-limit policy, live duplicate form verification, and mixed-version ownership writer cutover.

Migration 0073 production cutover, when later authorized: drain old ownership writers, apply 0073, and deploy the episode-aware API together. Do not backfill historical episode UUIDs. Do not enable exceptions while an old writer can still assign a lead.

## Final commit and working tree

- Reconciliation commit: `f9b4c65c2c50e0b6db280627f692dcf7c5ce33ab`
- Reconciliation parent: `ccfb858ce1fa625e0d2ccf3bd78a07016248c789`
- Acceptance documentation is a later commit on `phase-3b-follow-up-management`.
- No remote was updated.
