# Phase 3B final verification

Date: 2026-12-08.

Classification: **PHASE 3B READY FOR MANAGEMENT ACCEPTANCE**

This is not management approval. Production release blockers stay open.

## Checkpoint

- Starting HEAD: `5646b0958f206d7d99020fc53ef0424c95061f04`
- Branch: `phase-3b-follow-up-management`
- Isolated database: `propninja_phase3a_test` on `127.0.0.1:5434`
- API: `http://127.0.0.1:3012`, scheduler disabled
- Web: `http://127.0.0.1:3010`, heap 2048 MB
- Ports 5432 and 5433 were not used. Port 3000 was not stopped. No migration was regenerated.

## Concurrency A–Z

Application services ran on the isolated database. Race cases used two transactions and `pg_stat_activity.wait_event_type = 'Lock'`.

| Id | Result |
|----|--------|
| A | One unresolved exception. Loser `EXCEPTION_ALREADY_ACTIVE`. Count unchanged. Lock wait observed |
| B | One completion. Loser `DUPLICATE_FOLLOW_UP`. Count increased by 1. Lock wait observed |
| C | Both start orders. Old episode has no unresolved exception. Owner and episode move |
| D | Both start orders. Future follow-up remains. No unresolved exception |
| E | Both start orders. Visit closes or blocks the exception. No unresolved exception |
| F | Expired row replaced once. Second insert rejected. Lock wait observed |
| G | A later cancel does not reopen a closed exception. An overlapping completion and cancel either commits one completion or returns `NEXT_ACTION_REQUIRED` with the count unchanged |
| H | Invalid duration leaves status, episode, and exception rows unchanged |
| I | The waiter reads `clock_timestamp()` after the lock. The row closes as `expired` and one replacement is inserted. Lock wait observed for 4.5 seconds |
| J | A to B to A creates new episodes. The original exception stays `reassigned` |
| K | Same-user assign rotates the episode and closes the exception |
| L | NA-pool release clears the owner and episode. Later insert is `EXCEPTION_ASSIGNMENT_EPISODE_INVALID`. Resolution actor is `system` |
| M | Calling-data reassignment closes the exception as `reassigned` / `user` |
| N | Release actor is `system` and `resolved_by` is null |
| O | Soft delete sets `lead_archived` / `user`. A later insert does not add an unresolved row |
| P, Q | Stored episode and organization come from the locked lead |
| R | Leaving a covered status closes `status_changed`. Returning without a next action is `NEXT_ACTION_REQUIRED` |
| S | Duplicate create and a failed exception insert leave the round-robin cursor unchanged. A successful create advances it once. No orphan lead remains |
| T | History-less A to B to A writes no assignment-history rows and three episode ids |
| U | Concurrent lazy initialization stores one episode. Lock wait observed |
| V | An unassigned lead stays null. A note does not allocate an episode |
| W | An unchanged-owner patch keeps the episode created by the explicit assign |
| X | A thrown ownership transaction restores the owner, episode, history count, and open exception |
| Y | User deletion reassigns the lead onto a new episode and removes the user |
| Z | A history-less assign does not change `assignedFrom` results that depend on written history rows |

Scenarios H, J, K, N, P, Q, R, T, V, W, and Y are single-transaction or ordered commits. A second connection cannot change their result, so they were not started as races. A, B, C, D, E, F, G, I, and U recorded a lock wait.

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

## Still open

Native mobile runtime, the 100,000-lead benchmark, the Linux standalone build, a full monorepo suite, load testing, the refresh rate-limit policy, and a live duplicate form remain production release blockers. No remote push, merge, or deploy was performed. Phase 3C was not started.

Mixed-version cutover, when production is later approved: stop the old API writers, apply migration 0073, and deploy this API before any client sends an exception. Do not backfill episode ids.
