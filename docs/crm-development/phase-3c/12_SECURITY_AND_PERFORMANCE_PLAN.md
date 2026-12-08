# Security and performance plan

Forged outcomes, timestamps, episode ids, and replayed sessions must fail closed. The due query uses `lead_assignment_escalations_due_idx`. No benchmark was run. The provenance tests cannot pass until an attestor exists.

## Preserved controls

HttpOnly web session, mobile Bearer, anonymous and per-user rate limits, agent ownership, manager visibility, administrator permissions, database target guards, `runExclusiveJob`, and disabled external providers. No new monitoring vendor.

Escalation notifications are inserted with push disabled. The feature flag defaults off.

## Authorization rules

List and detail queries join the lead and apply the same assignee / manager / admin scope already used by lead reads. A notification id is returned only to the notification's `user_id` or an administrator. Episode ids in the URL are not trusted as permission.

| Future test | Intent |
|-------------|--------|
| Agent requests another assignee's escalation | 403 or 404, no payload |
| Manager opens an episode outside current lead visibility | 404 |
| Cross-organization id | Ignored. Single-tenant filter remains `SINGLE_TENANT_ORG_ID` |
| Forged `started_at`, actor, or episode on a call insert | Server clock and locked lead win |
| Forged manager id | Recipient is read from `users`, not from the body |
| Duplicate job | One `escalated_at` |
| Previous episode event | Does not stop the current row |
| Flag disabled | Job sets nothing. Writes that would start a timer do not insert |

## Performance

| Control | Proposal |
|---------|----------|
| Due query | Partial index, `limit` 100 |
| Dashboard | Filter on indexed `due_at` or `escalated_at`, then join leads for the page only |
| Pagination | `due_at`, `assignment_episode_id` |
| Retries | Update `where escalated_at is null` |
| Logs | Episode id, lead id, result code. No phone, name, or note body |

## Metrics, from structured logs

Eligible open rows, active timers, pending due rows, milliseconds from `due_at` to `escalated_at`, duplicate skips, failed transactions, stale episode skips, missing manager, invalid schedule, and whether the exclusive lock was acquired. These are log fields, not a new telemetry package.
