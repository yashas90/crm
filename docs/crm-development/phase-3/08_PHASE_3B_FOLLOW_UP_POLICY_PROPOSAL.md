# Phase 3B follow-up policy proposal

Superseded for implementation by `docs/crm-development/phase-3b/`. Management authorized local Phase 3B work on 2026-12-04. The approved enforcement status is `qualified` only. An upcoming visit must be `scheduled` or `reminder_sent` and strictly in the future. A completed visit does not qualify. Exception text is not stored until a schema is approved. The bullets below are the original proposal and are not the implementation.

Management approved the objective: active qualified leads need a follow-up, with exceptions. The existing task and `nextFollowupAt` fields are enough. Do not add a second follow-up table.

## Proposed policy for approval

- Statuses that require a next follow-up: `qualified` and `negotiation`.
- Exempt: `new`, `contacted`, `won`, `lost`, `not_interested`, `dropped`.
- A future `nextFollowupAt`, or a completed site visit whose stored time is still in the future, satisfies the requirement.
- Enforce only when a user sets a lead to `qualified` or `negotiation`, or completes the current follow-up on those statuses.
- Do not block opening the lead or adding a note.
- Superseded: an admin or manager had to record the exception, and an agent could not. The approved rule is that a sales executive may record a nonempty reason without manager approval.
- Do not create tasks for historical rows. List them for review.
- Do not send customer reminders.
- Opt-out blocks that channel only. It does not remove the need for an internal follow-up.
- Last write wins on `nextFollowupAt`, using the existing update route. Concurrent edits are not a new lock.

This list is a proposal. Do not enforce it until management approves these bullets.
