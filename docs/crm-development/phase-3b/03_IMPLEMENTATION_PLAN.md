# Implementation plan

Implemented in this phase:

- Decide the next action on the server before a qualified create, before a transition into `qualified`, and before a qualified follow-up completion is written.
- Reject a qualified create before round-robin runs, so a rejected create does not move the assignment cursor.
- Keep the follow-up completion decision inside the existing lead transaction, after `SELECT ... FOR UPDATE`.
- Add `missingNextAction` to the existing lead list query and `needsFollowUpReview` to the existing stage counts.
- Show the requirement on the existing web follow-up panel and edit form, and add a review control on the existing lead inbox.
- Show the same requirement on the existing mobile follow-up card. The mobile app does not calculate a different rule.

Not implemented:

- Exception persistence.
- Phase 3C escalation.
- A new status, team model, index, or migration.
- A change to commission, TCF, incentives, or the marketplace.

A repeated follow-up completion is detected when the requested `nextFollowupAt` ISO timestamp equals the latest `follow_up` activity metadata `nextFollowupAt`. A later legitimate completion that reuses that exact timestamp is rejected. That limitation is recorded rather than solved with a new column.
