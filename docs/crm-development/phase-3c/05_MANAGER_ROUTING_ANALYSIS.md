# Responsible manager routing

D-3C-03 is approved. The order is active same-organization `reporting_to_id`, then `general_manager_id`, otherwise `missing_manager`. No admin fan-out. The read happens at escalation time. Details: `22_NOTIFICATION_IDEMPOTENCY_AND_MIXED_VERSION_SAFETY.md`.

## Verified schema

There is no `teams` table in `packages/db/src/schema/index.ts`.

`users` has two nullable self-references:

- `general_manager_id`
- `reporting_to_id`

Both are indexed. `apps/api/src/services/userService.ts` clears them on user delete and accepts them on create and update. `apps/api/src/services/reportService.ts` treats either column as "people who report to these managers" for report scope. That is visibility math, not a single escalation recipient.

`apps/api/src/services/siteVisitTrackingService.ts` `managerIdsFor` uses `reporting_to_id` when it is set and different from the agent. Otherwise it notifies every active admin. Organization-wide manager visibility on leads is a separate permission. It does not name a recipient.

Roles remain `admin`, `manager`, and `agent`.

## What cannot be assumed

A manager who can see every lead is not automatically the escalation recipient. Notifying every manager, or every admin, would contradict "the responsible manager".

## Proposed routing at escalation time

Read the assignee under the lead lock, at the moment the threshold is reached, not at assignment start.

1. If `reporting_to_id` points at an active `manager` in `SINGLE_TENANT_ORG_ID`, that user is the recipient.
2. Otherwise if `general_manager_id` points at an active `manager` in the same organization, that user is the recipient.
3. Otherwise record `missing_manager`. Do not guess. Do not fan out.

| Case | Proposed behavior |
|------|-------------------|
| One responsible manager | One notification, one stored recipient |
| Two columns set | `reporting_to_id` wins. This priority is a decision until management confirms it |
| Missing, inactive, or deleted manager | `missing_manager`. Administrators can see that queue because they already administer users. They are not each sent a copy |
| Manager link changes before the threshold | The read at escalation time uses the new link |
| Executive reassignment | New episode, new assignee, new routing read when that episode comes due |
| Administrator visibility | Existing admin lead access stays. The escalation centre adds no permission |

No team module is proposed. Lead visibility rules are unchanged.

The column priority and the no-admin-fan-out rule are decision D-3C-03. The data model can store one `escalation_manager_id` either way.
