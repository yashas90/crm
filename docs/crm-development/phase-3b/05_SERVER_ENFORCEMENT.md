# Server enforcement

The decision module is `apps/api/src/lib/nextActionRequirement.ts`. Routes return HTTP 422 with the existing `{ ok: false, error: { code, message } }` body.

## Where it runs

- `POST /api/leads` checks a requested `leadStatus` of `qualified` before `autoAssignLead` and before `createLead`.
- `createLead` checks again before insert. A new lead has no visit, so create-as-qualified requires a future `nextFollowupAt`.
- `updateLead` checks only when the resolved status becomes `qualified` and the stored status is not already `qualified`. The check runs before the update transaction.
- `updateFollowUp` checks when `markComplete` is true and the locked lead status is `qualified`. The check runs inside the transaction after the row lock and before the update.

Opening a lead, adding a note, changing a non-qualified status, and scheduling a follow-up without completion are not blocked by this rule. A non-qualified completion still rejects a blank or nonblank `exceptionReason` so the field cannot be stored by a side path.

## Valid next action

A. `nextFollowupAt` strictly after server `new Date()`.

B. A visit returned for that lead id, with status `scheduled` or `reminder_sent`, and start strictly after server now. The visit query is `where lead_id = the lead`. A visit whose `leadId` does not match is ignored.

C. Not available. Any present `exceptionReason` is a 422. The value is not copied into the lead update.

If completion is allowed only by a visit, the submitted past timestamp is not written over `next_followup_at`.

## Atomic behavior

A rejected qualification throws or returns before the lead update, so the status is not partially written. A rejected completion throws inside the transaction before `update` and before the activity insert. Drizzle rolls the callback back when the callback throws.

The same transaction takes `select id from leads where id = ? for update`, re-reads the row, and compares the requested timestamp with the latest follow-up activity. A second completion with the same timestamp returns `DUPLICATE_FOLLOW_UP` and does not increment `follow_up_count`.

This ordering was reviewed in source. A two-session database race was not executed in this phase.

## Compatibility

`exceptionReason` is an optional string on create, update, and follow-up bodies. Older clients that omit it still hit the server check. Clients that send a future `nextFollowupAt` keep the previous success path. `missingNextAction=true` is an optional list filter. Stage counts add `needsFollowUpReview`. Error codes are `NEXT_ACTION_REQUIRED`, `EXCEPTION_REASON_REQUIRED`, `EXCEPTION_NOT_SUPPORTED`, and `DUPLICATE_FOLLOW_UP`. Responses do not add another lead's id.
