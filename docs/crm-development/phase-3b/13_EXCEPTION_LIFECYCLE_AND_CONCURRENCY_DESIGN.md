# Exception lifecycle and concurrency

This is the behavior to implement after the exact schema is approved. This batch does not implement it.

Covered statuses are `qualified` and `negotiation`. Enforcement runs when a lead enters a covered status, including a move between those two statuses, and when a follow-up is completed while the locked status is covered. An effective exception, a future follow-up, or an eligible visit satisfies that check. Opening a lead, adding a note, and other edits stay available. No customer message is sent.

An exception is effective only when `resolved_at` is null and server time is strictly before `expires_at`. A resolved or expired row is never made effective again.

## Lifecycle

| Event | Result |
|-------|--------|
| Create, reason omitted, another valid next action present | No exception row |
| Create, reason trimmed empty | `EXCEPTION_REASON_REQUIRED`, no row |
| Create, duration omitted | `expires_at = created_at + 48 hours` |
| Create, `exceptionDurationHours` from 1 to 168 | `expires_at = created_at + that many hours` |
| Create, duration outside 1 to 168 | `EXCEPTION_DURATION_INVALID`, no row |
| Create while another unresolved and unexpired row exists | `EXCEPTION_ALREADY_ACTIVE`. Do not change the existing `expires_at` |
| Create after the open row is expired | Same transaction closes it as `expired`, then inserts the new row |
| Create after a resolved row | Insert a new row. The old row stays resolved |
| Same request also schedules a future follow-up or an eligible visit | Do not insert an exception |
| A later operation saves a future `next_followup_at` | Close the open row as `follow_up_scheduled` |
| A later operation saves an eligible visit (`scheduled` or `reminder_sent`, same lead, start strictly after server time) | Close the open row as `site_visit_scheduled` |
| `assigned_to` changes, including to null, or a new `lead_assignments` row is inserted | Close the open row as `reassigned` |
| `expires_at` is reached | The row is not effective. The next replacement or enforcement transaction closes it as `expired` before any new insert. The lead is in the review set if no other valid next action remains. Other workflows stay open |
| Soft delete (`deleted_at`) | Not an approved closer. The row stays as it is. History remains because the lead row remains. Enforcement queries already ignore soft-deleted leads |
| Status moves from a covered value to `new`, `contacted`, `won`, `lost`, `not_interested`, or `dropped` | Not an approved closer. The open row stays unresolved until expiry, reassignment, or a scheduled next action. Enforcement stops because the status is no longer covered |
| Status moves between `qualified` and `negotiation` | Leave the open row unchanged. Both are covered, so an effective exception still satisfies the transition |
| Visit that previously resolved an exception is cancelled, or the follow-up that resolved it is cleared or completed | Do not clear `resolved_at`. The lead returns to review if nothing else is valid. The next enforcement operation must supply a new next action or a new exception |

Default and maximum are elapsed hours, not working hours. The database check allows any `expires_at` strictly after `created_at` and at most 168 hours later. The API proposal uses whole hours from 1 to 168 so the approved hour units are exact. A duration shorter than one hour is not in the proposal.

## Remaining decisions

These are not encoded as extra resolution reasons or extra checks.

- Whether a soft-deleted, archived, or terminal lead should close an unresolved exception, and which `resolution_reason` would say so. There is no `inactive` lead status. Soft delete is `deleted_at`. The proposal does not auto-resolve.
- Whether leaving a covered status for `new`, `contacted`, `won`, `lost`, `not_interested`, or `dropped` should close the row. The proposal does not auto-resolve. A later approval must name the reason before it is added to the check.
- Whether an unassigned covered lead may record an exception. `lead_assignments.to_agent_id` is not null, so this proposal rejects creation until an assignment episode exists.
- Whether a custom duration may be shorter than one hour. Default 48 and maximum 168 are approved. The API proposal uses whole hours.
- `resolved_by` is null only for `expired`, because no system user exists. A user-driven close always stores the actor.
- A background expiry sweep was not approved. The unique index requires the request that inserts a replacement to close the expired row first. Review can show an expired unresolved row without a job.
- A request that includes both a reason and a valid follow-up or visit does not insert an exception. That follows the rule that scheduling resolves an exception. It is not a separate approval.

## Lock order

Every transaction that creates, closes, or relies on an exception or a next action takes locks in this order:

1. `leads` row, `SELECT id FROM leads WHERE id = $id FOR UPDATE`.
2. The unresolved `lead_follow_up_exceptions` row for that lead, `FOR UPDATE`, when one exists.
3. The `site_visits` row, `FOR UPDATE`, only when that statement updates or cancels an existing visit.

Inserts of a new exception, a new `lead_assignments` row, a new visit, or a `lead_activities` row happen after those locks, in the same transaction. Do not lock a visit, an assignment, or an exception before the lead. A lead lock does not by itself block a visit write. Visit create, update, cancel, and the public token cancel must take the lead lock before they change a visit that can satisfy or remove a next action.

Participants:

- `leadService.createLead` and `updateLead` when the resulting status is covered, or when `assignedTo` or `nextFollowupAt` changes
- `leadService.updateFollowUp`
- `leadService.assignLead`, bulk assign, and import reassign
- NA-pool release and `callingDataService.reassignLead`
- `siteVisitService.create`, `update`, and `cancel`
- `siteVisitPublicService.cancel`

`updateFollowUp` already locks the lead and then checks the latest follow-up activity before it increments `follow_up_count`. The exception lock is added after that lead lock and before the activity insert. A second completion waits on the lead lock, sees the first activity, and returns `DUPLICATE_FOLLOW_UP` without a second count or a second activity.

The partial unique index is the backstop for two exception inserts. The lead lock is what keeps the expiry-close and the insert in one order. If the application forgets the close, the index aborts the second unresolved insert and the transaction rolls back.

## Concurrent cases

| Race | Winner's commit | Loser, after it obtains the lead lock |
|------|-----------------|----------------------------------------|
| Two exception creates | Inserts one unresolved row | Sees that row still unexpired and returns `EXCEPTION_ALREADY_ACTIVE` |
| Create versus reassignment | Either closes or inserts first | If assignment committed first, the create reads the new episode and may insert a new row. If the create committed first, the assignment closes it as `reassigned` |
| Create versus scheduling a follow-up or visit | The scheduler closes an open row as it saves the next action | The create either inserts against the new episode's still-open slot or finds the next action and does not insert |
| Expiry versus replacement | Closes the expired row, then inserts | Waits, then either inserts a different new row only if the first transaction did not, or gets `EXCEPTION_ALREADY_ACTIVE` |
| Two follow-up completions | Increments once and inserts one activity | `DUPLICATE_FOLLOW_UP` |
| Qualification versus a concurrent follow-up or visit change | Whichever locks the lead first writes its next action | The other reads the committed next action or the committed status and re-validates |
| Visit cancel versus completion that wanted that visit | Cancel locks the lead, then the visit, and marks the visit ineligible | Completion no longer sees an eligible visit and needs another next action |

Validation failure throws before the lead update, the completion update, and the activity insert, so the transaction rolls back.

## Tests to run only after a migration is approved

Use PostgreSQL `127.0.0.1:5434`, database `propninja_phase3a_test`, and two independent connections. Do not treat `Promise.all` as proof of overlap. The harness must observe the second session in `pg_stat_activity` with `wait_event_type = 'Lock'` on the lead row before the first session commits.

Synthetic rows only. No customer messages. Suggested cases:

- Two sessions insert an exception for one lead. One commits. The other rolls back with `EXCEPTION_ALREADY_ACTIVE`. One unresolved row remains.
- Two sessions complete the same follow-up. One activity row and one count increment remain.
- Session A holds the lead lock after inserting an exception. Session B is blocked in reassignment. After A commits, B commits and the exception is `reassigned`. A following assignment back to the first user leaves that row resolved.
- Session A schedules a future follow-up while B is blocked on exception create. The committed result is a follow-up and no unresolved exception, or the exception from A is closed by the follow-up, never both effective.
- Session A locks a row whose `expires_at` equals the test clock. A closes it as `expired` and inserts a replacement. B, released after A's commit, cannot insert a third unresolved row.
- A qualification that fails the next-action check rolls back. The status and `follow_up_count` match the pre-transaction values.
- An agent connection cannot insert or read an exception for a lead it cannot edit or view. A manager connection can read the history of leads it can already list.
- `expires_at` equal to the clock is not effective. One millisecond before is effective. Duration 48 is accepted. Duration 168 is accepted. Duration 169 is rejected by the API and by the check.
- A transition to `negotiation` without a next action is rejected once enforcement is extended. A transition between `qualified` and `negotiation` does not resolve an effective exception.
- A covered lead with no next action remains readable and editable. The review query includes it. No message table is written.
