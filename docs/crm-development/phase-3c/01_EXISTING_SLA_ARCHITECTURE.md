# Existing first-contact SLA architecture

Verified from source. This is not the proposed 30-minute assignment escalation.

## What exists

The shipped SLA is an inactivity flag. It is not a 30-minute first-contact deadline and it does not know `assignment_episode_id`.

| Piece | Location |
|-------|----------|
| Column | `leads.sla_breached_at` in `packages/db/src/schema/index.ts` |
| Thresholds | `SLA_THRESHOLD_DAYS` = 1, 3, 7, 14. Default 3. `apps/api/src/services/slaService.ts` |
| Active statuses | `new`, `contacted`, `qualified`, `negotiation` |
| Engagement clock | `coalesce(last_activity_at, last_contacted_at, created_at)` via `lastEngagementAtSql()` |
| Breach | `syncBreachedFlags()` sets `sla_breached_at` when engagement is older than 3 days and the flag is null |
| Clear | Same function nulls the flag when engagement is fresh or the status leaves the active set |
| Job | `apps/api/src/jobs/slaBreachJob.ts`, every 15 minutes, `runExclusiveJob("sla-breach-sync")` |
| Notification | Type `SLA_BREACH` to `leads.assigned_to`, deduped by `hasSlaBreachNotification` on payload `leadId` |
| API | `GET /api/sla/config`, `/api/sla/summary`, `/api/sla/breached` in `apps/api/src/routes/sla.ts` |
| Web | `apps/web/src/lib/sla.ts`, `apps/web/src/hooks/use-sla.ts`, `apps/web/src/components/sla/lead-sla-badge.tsx`, `apps/web/src/components/sla/sla-breached-table.tsx` |
| Tests | `apps/api/src/routes/sla.test.ts` |

There is no SLA start column, no SLA due column, and no completion row. "Completion" is the next engagement timestamp moving inside the day window, which clears the flag. Notes, calls, and other activity all move `last_activity_at` when those writers update it. That is broader than a verified contact attempt.

## What must stay

Do not change `sla_breached_at`, `slaService`, or `slaBreachJob` to mean a 30-working-minute assignment timer. Do not reset the flag when an assignment episode starts or stops. Reports and badges that read `slaBreachedAt` keep today's meaning.

## Proposed assignment escalation

A separate lifecycle, documented in `04_ASSIGNMENT_EPISODE_TIMER_DESIGN.md` and `08_DATABASE_OPTIONS_AND_SCHEMA_PROPOSAL.md`. It measures 30 working minutes from a new assignment episode. It notifies the responsible manager. It does not write `sla_breached_at`.
