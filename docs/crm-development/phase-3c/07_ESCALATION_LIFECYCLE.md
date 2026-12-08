# Escalation lifecycle

D-3C-05 and D-3C-06 are approved. A trusted receipt before `due_at` that is processed later is `timely_processed_late`. Disablement does not delete rows or move `due_at`. No current call writer can produce a trusted receipt.

Persisted fields are `started_at`, `due_at`, `stopped_at`, `stop_reason`, `escalated_at`, `escalation_manager_id`, `notification_id`, and the contact event identity. Display labels are derived. Nothing is deleted to "clear" an escalation.

| Event | Persisted effect |
|-------|------------------|
| New assignment with `episodeReplaced` | Insert row. `started_at` after the lead lock. `due_at` from the schedule snapshot |
| Waiting for working hours | No write. Derived while the clock is outside the snapshot and `due_at` is in the future |
| Active countdown | No write |
| Verified attempt before `due_at` | `stopped_at`, `stop_reason = contact_attempt`, event id and server receipt. `escalated_at` stays null |
| Due and still open | Job sets `escalated_at`, manager id, and `notification_id` |
| Attempt after escalation | Set stop fields. Leave `escalated_at` and the notification |
| Reassignment, including same-user explicit and history-less | Stop the old row with `reassigned`. Insert a new row for the new UUID |
| Unassignment | `stop_reason = unassigned`. No new row |
| Soft delete / archival | `stop_reason = archived` in the same transaction as `deleted_at` |
| Hard delete | Not performed by the current lead archive path. The proposed FK does not cascade |
| Manager change | No write until escalation. The recipient is read then |
| Duplicate event | Second apply sees `contact_event_id` already set |
| Delayed event | Stop fields update. History stays. Whether a receipt at or before `due_at` that arrives after the job changes the label is decision D-3C-05 |
| Scheduler retry after commit | `escalated_at` is set. No second notification |
| Scheduler failure before commit | Row still open. Next poll retries |

Lead archival versus a racing job is covered by the lead-row lock: the archive transaction and the job cannot both commit an escalation for a lead that is deleted in the same lock scope. The job re-reads `deleted_at` and the episode UUID after it acquires the lock and aborts when they no longer match.

No automatic reassignment. No customer message. Phase 3B exception rows are not closed or opened by this lifecycle.
