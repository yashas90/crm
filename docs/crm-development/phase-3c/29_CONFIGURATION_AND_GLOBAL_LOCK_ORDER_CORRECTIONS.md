# Configuration linearization and lock order

The previous note allowed assignment and the job to read `escalation_schedules` without a lock. That is withdrawn. A second unlocked read is not the fix.

Every eligibility decision takes a row lock on `escalation_schedules` for the tenant and holds it until commit.

| Transaction | First locks | Then | Timestamp |
|-------------|-------------|------|-----------|
| Enable, disable, or edit the schedule | `escalation_schedules` `FOR UPDATE` | Nothing else. Does not lock leads | `clock_timestamp()` after the schedule lock for `updated_at`, `activated_at`, or `disabled_at` |
| Create or reassign, when a timer may be inserted | Schedule `FOR SHARE`, then sorted leads `FOR UPDATE` | Exception and visit only if this transaction already updates them. Then the old escalation row, then the new escalation row | `started_at` is `clock_timestamp()` after the lead lock |
| Round-robin create | Existing rule row `FOR UPDATE`, then schedule `FOR SHARE`, then the new lead, then its escalation row | Does not lock a lead and then the rule | Same `started_at` |
| Session create | Schedule `FOR SHARE`, then lead `FOR UPDATE` | Escalation row `FOR UPDATE`, then insert the session | `created_at` after the lead lock. Commit before any provider call |
| Dispatch claim | Lead `FOR UPDATE`, then the session row | No schedule lock. No provider call inside the transaction | Claim time after the session lock |
| Callback insert | Insert the inbox row only | No lead lock | `received_at` at insert |
| Evidence and timer resolution | Schedule `FOR SHARE`, then lead, then the escalation row, then the session, then the inbox row if linked | Notification insert only when escalating, in this same transaction | Receipt adopted or set as in `28`. Resolution `clock_timestamp()` after the escalation lock |
| Job | Schedule `FOR SHARE`, then one lead, then that escalation row | Notification insert or missing-manager update. Next id only after commit | Decision clock after the escalation lock |

Disablement that commits before the assignment's `FOR SHARE` means the assignment sees `enabled = false` and inserts no timer. An assignment that commits its timer first keeps that row when disablement commits later. The job's `FOR SHARE` sees the disablement and inserts no notification. A notification that committed first remains. A schedule edit does not update an existing `due_at` or `schedule_snapshot`.

The job never locks the round-robin rule. No transaction locks a lead and then the schedule or the rule. No transaction holds a lead lock during a provider HTTP call. Bulk lead ids are sorted.

Phase 3B order inside the lead section is unchanged: lead, then the unresolved exception when that transaction updates it, then the visit when that transaction updates it.
