# Exception lifecycle and concurrency

The scenario matrix, the full lock list, and the SQL live in `15_FINAL_SCHEMA_APPROVAL_CANDIDATE.md`. This file is the behavior summary. Nothing here is implemented.

Covered statuses are `qualified` and `negotiation`. An exception is effective only when it is unresolved, its `expires_at` is strictly after the post-lock evaluation time, its `assignment_id` is the current episode, its `org_id` matches the lead, and the lead status is still covered. A closed row stays closed.

## Lifecycle

| Event | Result |
|-------|--------|
| Duration omitted | 48 elapsed hours from the evaluation time |
| Duration 1 to 168 whole hours | That many elapsed hours |
| Any other duration, or a client-supplied expiry timestamp | Rejected. The timestamp columns are server-set |
| Blank reason | `EXCEPTION_REASON_REQUIRED` |
| Second unexpired unresolved row | `EXCEPTION_ALREADY_ACTIVE`. `expires_at` is not changed |
| Previous row expired | Same transaction closes it as `expired` with actor `user`, then inserts the new row |
| Previous row already closed | Insert a new row. The old row stays closed |
| Future follow-up saved | Close as `follow_up_scheduled` |
| Eligible visit saved | Close as `site_visit_scheduled` |
| `assigned_to` changes, including to null, or a new episode is inserted | Close as `reassigned`. A job with no user uses actor `system` |
| Status leaves `qualified` and `negotiation` | Close as `status_changed` |
| `deleted_at` is set | Close as `lead_archived` |
| Status moves between `qualified` and `negotiation` | Leave the row unchanged if it is still effective |
| Visit cancelled or follow-up removed after it had closed an exception | Do not clear `resolved_at`. The lead is in review if nothing else is valid |
| Lead unassigned, or latest episode is not the current owner | `EXCEPTION_ASSIGNMENT_EPISODE_INVALID`. Reassignment itself still commits |

`assignWithHistory: false` still changes the owner and still closes the exception. It does not write an episode. The latest stored episode is not treated as current when `to_agent_id` merely matches the owner. Exception creation is rejected unless this transaction inserted the episode. That rejection is the preflight blocker in document 15, because a legitimate older episode cannot be distinguished from stale A1.

## Time and locks

After the locks below, the transaction reads `clock_timestamp()` once. Tests inject that instant. `now()` is not used, because it is frozen at transaction start and a lock wait can cross `expires_at`.

`created_at` has no database default. Both `created_at` and `expires_at` are the evaluation instant and that instant plus the hour count.

Lock order:

1. Lead ids, sorted, `FOR UPDATE`.
2. Each lead’s unresolved exception, `FOR UPDATE`.
3. The visit row, `FOR UPDATE`, only when this statement updates or cancels that visit.

Round-robin state is locked only while creating a lead that needs a rule, and it is locked before the new lead row exists. Visit and follow-up transactions do not lock that state.

A lead lock does not cover `site_visits` unless `siteVisitService` create, update, and cancel, and the public token cancel, take the lead lock first. `updateFollowUp` already locks the lead. Assignment, import, calling-data reassign, NA-pool release, soft delete, and qualification must do the same before they change the owner, the status, or the next action.

The partial unique index rejects a second unresolved insert. The application maps that unique violation to `EXCEPTION_ALREADY_ACTIVE` and rolls back.

## Tests

Scenarios A through S, both start orders, independent connections, and `pg_stat_activity` lock-wait evidence are specified in document 15. They are not run in this batch. The database is the isolated cluster on port 5434 only, and only after the migration is approved.
