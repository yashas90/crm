# Scheduler and concurrency design

The proposed job stays separate from `slaBreachJob`, polls about every 60 seconds, and takes at most 100 due rows. Missing-manager rows use a separate index. The future test list is `21_FINAL_POSTGRESQL_CONCURRENCY_MATRIX.md`. It was not executed.

Not implemented. Existing jobs are not modified.

## Existing scheduler

`apps/api/src/lib/schedulerMode.ts`: `auto`, `bullmq`, `legacy`, `disabled`. `auto` uses BullMQ when Redis is configured and legacy timers otherwise. `bullmq` without Redis fails closed. `disabled` starts no schedulers. Vitest forces the disabled plan.

`apps/api/src/lib/jobExecutionLock.ts` `runExclusiveJob` uses Redis `SET NX` when Redis is up, and a PostgreSQL advisory lock otherwise. A held lock skips the run. It does not run unlocked.

SLA already uses that helper on a 15-minute interval. Extending `syncBreachedFlags` would mix a 3-day inactivity update with a 30-working-minute episode update and would take broader lead updates. A separate exclusive job name is justified: `assignment-escalation`.

## Proposed poll

Candidate cadence: about one minute. That cadence is not an approval to start a job. The eligibility threshold remains 30 working minutes. Poll delay is extra. The design does not promise the notification on the exact second. It promises the row is selected once `due_at <= clock_timestamp()` and the episode is still open.

| Topic | Proposal |
|-------|----------|
| Batch | 100 due rows, ordered by `due_at`, then episode id |
| Query | Partial index. No full `leads` scan |
| Ownership | `runExclusiveJob("assignment-escalation")` |
| Retry | Next poll. Committed work is skipped |
| Workers | The exclusive lock allows one runner. The primary key still protects a lock-expiry overlap |
| Stale episode | After the lead lock, the loaded UUID must equal the row. Otherwise skip and count a stale rejection |
| Revalidation | Re-read assignee, `deleted_at`, and `stopped_at` inside the transaction |
| `disabled` mode | Job does not start |
| Feature flag off | Job may start with the scheduler but updates nothing |
| Redis down | Advisory lock path, same as other jobs |
| Postgres down | The job fails. No in-memory escalation |

## Lock order

Keep the Phase 3B order, then take the new row:

1. `leads` `FOR UPDATE`, sorted when several.
2. Unresolved `lead_follow_up_exceptions` only when this transaction also changes an exception. The escalation job does not.
3. `site_visits` only when this transaction updates that visit. The escalation job does not.
4. `lead_assignment_escalations` `FOR UPDATE` for that episode.
5. Insert `notifications` and set `escalated_at`.

Do not lock `assignment_rule_state` in this job. Do not take the advisory lock inside the lead transaction. The runner holds the advisory lock around the batch, and each item uses its own short transaction. Request paths that already hold a lead lock must not call `runExclusiveJob`.

Contact-attempt transactions use the same order: lead, exception if that request already locks it, visit if that request already locks it, then the escalation row, then the call insert if it is in this transaction. Call insert is not a lock that other jobs acquire first.

## Future tests, not run in this phase

Use two PostgreSQL connections and a gate, and record `pg_stat_activity.wait_event_type = 'Lock'` when a wait is the proof.

| Case | Both orders |
|------|-------------|
| Contact attempt versus escalation | Attempt holds the lead, job waits. Job holds the lead, attempt waits. At most one escalation, and a timely attempt leaves `escalated_at` null |
| Reassignment versus escalation | Same lock pattern. Old episode stops. New episode is a new row |
| Two workers, same episode | Both pass the advisory lock only if it expires. Primary key and `escalated_at is null` leave one notification |
| Retry after commit | Second run does not insert |
| Failure before commit | `escalated_at` stays null |
| Notification insert failure | Escalation timestamp rolls back |
| Duplicate, delayed, previous owner, previous episode | As in the contact matrix |
| A to B to A, same-user explicit, history-less | Three, two, or one rows matching UUID rotation. History row count unchanged |
| Schedule change | In-flight row keeps snapshot `due_at` |
| Manager change | Recipient is the link read after the lock |
| Archive versus escalation | Deleted lead does not escalate |
| Phase 3B exception mutation versus escalation | Exception transaction does not wait on the escalation row unless it also stops the timer. Escalation job does not lock the exception row |

Deadlocks are avoided by never locking an escalation row before its lead, and by never locking round-robin state in the escalation job.
