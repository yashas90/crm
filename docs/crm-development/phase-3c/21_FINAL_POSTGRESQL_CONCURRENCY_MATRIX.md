# Final PostgreSQL concurrency matrix

Provider, dispatch, and callback cases are in `32_PROVIDER_FAILURE_AND_CONCURRENCY_TEST_MATRIX.md`. The rows below were not executed.

Not executed. Future runs use two connections, a gate, the real service functions, and `pg_stat_activity.wait_event_type = 'Lock'` when a wait is the proof. Both orders means the connection that acquires the lead lock first is swapped.

Shared expectations unless a row says otherwise: owner and episode follow the winning assignment transaction; a rolled-back transaction leaves no timer and no notification; `call_records` inserts do not set `verified_at`; historical escalation rows are not deleted.

| Id | Paths | Orders | Barrier | Final state |
|----|-------|--------|---------|-------------|
| A | Escalation job twice | Both workers | Second waits on episode row | One `escalated_at`, one notification |
| B | `logCall` versus job | Both | Lead lock | No verified stop. Job may notify if still due. Call row is not evidence |
| C | `assignLead` versus job | Both | Lead lock | Old episode `reassigned`. New episode has its own row. At most one notification on the old episode, and only if the job committed first and the assign then resolves without deleting it |
| D | `assignLead` versus `logCall` | Both | Lead lock | Episode moves. Call does not verify either episode |
| E | A to B to A, late E1 session | Delayed insert after E3 | None if the sessions are already committed. A race with assign uses the lead lock | E1 session stays bound to E1. E3 timer unchanged |
| F | Same-user `assignLead` versus late session | Both | Lead lock | New UUID and new timer. Old session cannot verify the new row |
| G | `assignLead` with `assignWithHistory: false` versus job | Both | Lead lock | New episode, no new `lead_assignments` row |
| H | Notification insert throws | Single transaction | None. The failure is injected before commit | `escalated_at` null, no notification |
| I | Escalation update throws | Single transaction | None | No notification |
| J | Worker rollback | Single | None | Retryable. `escalated_at` null |
| K | Retry after commit | Second connection reads | No wait required | Still one notification |
| L | Two completions of one session | Both | Session row | Still unverified. `verified_at` stays null |
| M | Body episode id differs from session | API | None | 422. Stored episode unchanged |
| N | Body actor or org | API | None | Ignored. Auth user and tenant win |
| O | Client outcome that would map toward `failed` | `POST /api/calls/log` | None | Route does not write `failed`. Timer unchanged |
| P | Genuine unsuccessful attempt | No path | — | Blocked. No writer can set `verified_at` |
| Q | Timely receipt processed after `due_at` | Job holds lock past deadline | Lead lock, both orders | When a trusted receipt exists and is `< due_at`, classification is `timely_processed_late` and `escalated_at` stays null if the contact transaction commits first. No trusted receipt exists today |
| R | Deadline during lock wait | Holder waits past `due_at` | Lead lock | Decision uses `clock_timestamp()` after the lock, not `now()` |
| S | Schedule update versus `createLead` | Both | Schedule row is not locked by create. Create reads the committed version | New row snapshots the version it read. Old rows keep their snapshot |
| T | Disable versus `createLead` | Both | Create reads `enabled` inside its transaction | Disabled commit first: no timer. Create commit first: timer exists and is not deleted by the later disable |
| U | Disable versus job | Both | Lead lock | Disable first: no notification. Job commit first: one notification remains after disable |
| V | Re-enable versus overdue job | Job after enable | None beyond the lead lock | Original `due_at`. Overdue unresolved rows can notify. No new row for leads created while disabled |
| W | Missing manager, then a valid `reporting_to_id` | Second poll | None | First poll sets `missing_manager` and no notification. Later poll may set the manager and one notification |
| X | User update of `reporting_to_id` versus job | Both | Job reads the link after the lead lock | Stored manager is the one visible after that lock and is not rewritten later |
| Y | `softDeleteLead` versus job | Both | Lead lock | `archived`. No notification if delete commits first |
| Z | Exception insert versus job | Both | Lead lock. Job does not lock the exception row | Exception lifecycle unchanged. Timer unchanged except the lead lock serializes them |
| AA | `deleteWithLeadReassignment` | Ordered per lead id | Lead locks in id order | New episodes. Old rows `reassigned`. User delete still succeeds because assignee has no FK |
| AB | `releaseLeadToNaPool` | One transaction | None | Owner null. `unassigned`. No new timer |
| AC | `callingDataService.reassignLead` | Versus job, both orders | Lead lock | New explicit episode even for the same agent |
| AD | Lazy episode init | One transaction | None | No escalation insert |
| AE | Same-owner patch | One transaction | None | Episode and timer unchanged |
| AF | Create throws after round-robin | One transaction | None | Cursor unchanged. No lead. No timer |
| AG | Two `createLead` allocations | Both | Rule row | Two leads, cursor advanced twice, two timers only if enabled |
| AH | Create while disabled | One transaction | None | Lead and episode exist. No timer |
| AI | Session org does not match lead | API | None | Rejected. No stop |
| AJ | Restart after commit | New process | None | Unique notification remains one |
| AK | Schedule version bump | Update schedule | None | Open `schedule_snapshot` and `due_at` unchanged |
| AL | Contact resolution while disabled | Session completion | Lead lock | Existing timer may be resolved only by a verified session. Verification is impossible today, so the row stays open |

Deterministic rows with one transaction (H, I, J, M, N, O, AB, AD, AE, AF, AH, AI, AJ, AK) do not need a second connection. P cannot be executed until an attestor exists. That gap is a development blocker, not a production deferral.
