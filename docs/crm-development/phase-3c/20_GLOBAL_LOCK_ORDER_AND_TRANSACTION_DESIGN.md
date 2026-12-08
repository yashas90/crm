# Global lock order and transactions

The unlocked configuration read in this note is corrected by `29_CONFIGURATION_AND_GLOBAL_LOCK_ORDER_CORRECTIONS.md`. Assignment and the job take `FOR SHARE` on `escalation_schedules` and hold it until commit. Provider calls stay outside those transactions.

## Order

1. `escalation_schedules` for that organization, only in the configuration transaction. Assignment and job transactions do not lock it. They read the committed row. This avoids a cycle with lead locks.
2. `leads` `FOR UPDATE`, ids sorted when a batch touches several.
3. Unresolved `lead_follow_up_exceptions`, only if this transaction already updates an exception.
4. `site_visits`, only if this transaction updates that visit.
5. `lead_assignment_escalations` for the episode.
6. `call_attempt_sessions` for that episode, after the escalation row, because the session foreign key points at the escalation row. Create the escalation row before the session.
7. `notifications` insert. No prior notification lock.
8. Round-robin `assignment_rule_state` stays where create already locks it: before the new lead row exists. The escalation insert for a new lead happens after the lead insert, in that same transaction, and does not lock the rule again.

Do not hold a set of escalation locks and then lock leads in another order. The job locks one lead, then that episode, then commits, then takes the next id.

## Authoritative clocks

`started_at` and session `issued_at` are `clock_timestamp()` after the lead lock, in the assignment transaction. Rollback removes them.

`contact_receipt_at` is the first trusted receipt. Nothing in the current API is a trusted receipt, so it stays null. A later attestor sets it once. Retries must update it only where it is null. `contact_processed_at` is a second `clock_timestamp()` after the escalation row lock. It must not replace `contact_receipt_at`.

Do not use `now()` or `transaction_timestamp()` for these decisions. Do not use the client `started_at`.

## Enabled check

Read `escalation_schedules` inside the assignment transaction after the lead lock. Do not cache it for eligibility. The insert happens only when `enabled` is true and `episodeReplaced` is true. A lead created while disabled gets no row. Re-enable does not insert one.

Disablement commits `enabled = false` on the schedule row only. It does not delete timers. The job reads `enabled` after the lead lock and skips notification when false. Contact resolution of an existing row is still allowed while disabled. It cannot set `verified_at` today.

## Mutation matrix

| Path | File | Episode | Timer | Close | Test |
|------|------|---------|-------|-------|------|
| `createLead` with owner or round-robin | `leadService.createLead` | New UUID when an owner is set | Insert in that transaction after the lead row | — | Rollback removes lead and timer. `AF`, `AG` |
| `updateLead` same owner | `leadService.updateLead` | Unchanged. Lazy init does not count as replaced | No | No | `AE`, `AD` |
| `updateLead` new owner | same | New UUID | Insert new, stop old `reassigned` | Yes | Lock lead, then old row, then insert |
| `assignLead` including same user and `assignWithHistory: false` | `leadService.assignLead` | Always new UUID | Insert new, stop old | Yes | No new `lead_assignments` row when history is false |
| `bulkAssignLeads`, `bulkReshuffleLeads` | `leadService` | Per lead, explicit | Same, ids sorted | Yes | |
| Import reassignment | `leadService` merge path | Patch, new UUID only when owner changes | Same | Yes | |
| `releaseLeadToNaPool` | `leadService.releaseLeadToNaPool` | Null | No new row | `unassigned` | `AB` |
| `softDeleteLead` | `leadService.softDeleteLead` | Lead row remains | No new row | `archived` | `Y` |
| `reassignLead` | `callingDataService.reassignLead` | Explicit new UUID | Insert and stop | Yes | `AC` |
| `deleteWithLeadReassignment` | `userService` via `bulkAssignLeads` | New UUID per lead | Insert and stop | Yes | `AA`. No FK on assignee, so history remains |
| User detach | `userService.detachUserBeforeDelete` | Release | No new row | `unassigned` | |
| Meta assign | `metaLeadIngestService` | Explicit when it assigns | Insert if enabled | — | Same transaction as the episode write |
| WhatsApp convert | `whatsappBlasterService` calls `createLead` | Same as create | Same | — | |
| Portal | No separate portal writer. Public site-visit cancel does not assign | — | — | — | |
| Round-robin preview | `assignmentRules` route | No lead write | No | — | Preview must not insert a timer |

Unassigned leads have a null episode and no open timer. Historical lazy initialization does not insert a timer.
