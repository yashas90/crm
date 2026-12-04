# Exception lifecycle implementation

`lead_follow_up_exceptions` stores a copy of the operational episode UUID. It is not a foreign key to the lead column.

Creation copies organization, lead, creator, and current assignee from locked server rows. The client does not supply those ids. Duration is an integer from 1 to 168, default 48. `created_at` and `expires_at` come from `clock_timestamp()` after the lead lock.

Qualified and negotiation both require a future follow-up, an eligible visit, an effective exception, or a new exception when status changes into or between those statuses, and when a follow-up is completed. An unresolved row is closed on reassignment, a future follow-up, an eligible visit, leaving the covered statuses, and soft delete. Closed rows are not reopened.

`GET /api/leads/:id/follow-up-exceptions` uses `canViewLead`, pages from 1, default size 25, maximum 500, ordered by `created_at` descending then `id` descending.

Review SQL includes both covered statuses and subtracts an exception only when its episode and assignee match the lead and it is unresolved and unexpired.
