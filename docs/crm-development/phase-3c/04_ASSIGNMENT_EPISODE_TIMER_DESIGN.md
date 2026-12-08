# Assignment episode timer design

Approved insert rule: a timer is created only when `episodeReplaced` is true and the schedule is enabled inside that transaction. The path matrix is `20_GLOBAL_LOCK_ORDER_AND_TRANSACTION_DESIGN.md`. `started_at` is `clock_timestamp()` after the lead lock.

## Verified episode behavior

`apps/api/src/lib/assignmentEpisode.ts` `decideAssignmentEpisode`:

| Mode | Result |
|------|--------|
| `explicit_assign` | New UUID, including the same user |
| `patch` with the same owner | Keep the UUID. If the owner exists and the UUID is null, lazy-init one UUID and `episodeReplaced` stays false |
| `patch` with a new owner | New UUID |
| `release` or null owner | UUID null |
| `touch` | Keep or lazy-init. `episodeReplaced` false |

History-less assign uses `explicit_assign` and skips `lead_assignments` (`assignWithHistory: false`). A to B to A therefore stores three UUIDs over time and may store zero history rows. Rollback of the ownership transaction restores the previous UUID. Round-robin cursor updates stay inside the create transaction.

## There is no durable episode start

| Candidate | Why it is not the start |
|-----------|-------------------------|
| `leads.created_at` | Lead birth, not this assignment |
| `leads.updated_at` | Any later edit. Lazy init in `createFollowUpException` also writes `new Date()` here |
| `lead_assignments.assigned_at` | Written only when history is requested. Default `now()` is transaction start, and the row is absent for history-less assigns |
| `leads.sla_breached_at` | Inactivity flag |
| Lazy-init time | Fills a UUID for an assignment that already existed. Inventing a start would fabricate history |

## Proposed start

When `episodeReplaced` is true, the same transaction that allocates the UUID inserts one escalation row and sets `started_at` from `clock_timestamp()` after the lead lock. Lazy init does not insert a row. Unassigned leads do not insert a row. Existing rows already in production are not backfilled.

That preserves initial assignment, history-less reassignment, same-user explicit reassignment, unchanged-owner patch, A to B to A, unassigned behavior, lazy init, ownership rollback, and round-robin rollback. A rolled-back assign rolls back the escalation insert with it.

## Timer state

Persisted on the proposed row: `started_at`, `due_at`, `stopped_at`, `escalated_at`.

Derived for display:

| Derived state | Rule |
|---------------|------|
| Waiting for working hours | `clock < due_at` and the snapshot says the clock is outside an interval, with zero working minutes elapsed |
| Active countdown | Inside an interval and `clock < due_at` and not stopped |
| Stopped | `stopped_at` is set and `escalated_at` is null |
| Escalated | `escalated_at` is set |
| Resolved after escalation | Both `escalated_at` and `stopped_at` are set |

The client countdown is a display of server `due_at` and server `clock_timestamp()`. It is not a second policy.
