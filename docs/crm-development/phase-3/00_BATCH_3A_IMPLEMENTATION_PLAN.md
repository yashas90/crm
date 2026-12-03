# Batch 3A — Implementation plan (not started)

**Branch:** `phase-3-lead-management`  
**Parent:** `docs/product-roadmap-registration` @ `b604e5a` (contains consolidated baseline `4e6acdc`)  
**Status:** AWAITING SCOPE APPROVAL — no application changes in this commit

Phase 3A improves presentation of workflows that already exist. It does not change round-robin, `phone_key` duplicate rejection, `lead_status` transitions, talk-time, or TCF/incentive formulas.

The Phase 1C notes 404 and empty `status` observations are not application defects. Notes are `POST /api/leads/:id/notes`. The API field is `leadStatus`.

## Reuse (no new schema)

| 3A item | Existing surface |
|---------|------------------|
| List, pagination, search, filters | `GET /api/leads` — web `leads-page-view`, mobile `LeadsScreen` |
| Ownership | List `assignedUser`; `GET /api/leads/:id/assignments`; assign routes stay as they are |
| `leadStatus` display | Column `leads.lead_status`. Labels only. Do not read or write a `status` alias |
| Activity timeline | Activities embedded on `GET /api/leads/:id`; web `lead-activity-timeline` |
| Notes | `POST /api/leads/:id/notes` with `{ text }`. Web and mobile hooks already call this path |
| Follow-ups | `GET /api/leads/followups/upcoming`, `GET /api/leads/overdue`, `PATCH /api/leads/:id/follow-up`. Today is the upcoming set whose `nextFollowupAt` falls on the current Asia/Kolkata day already used by the service |
| Duplicate feedback | Create returns 409 on `phone_key`. `GET /api/leads/lookup-phone` for a clear message. No merge |
| Requirements | Existing lead fields and `customFields` already returned on detail. Surface them. No new columns |
| Role actions | `canViewLead` / `canEditLead` stay server-side |
| Loading, empty, error | Page-local states on the lead list and detail only |
| Web and mobile | Same JSON contracts |

## In scope after approval

1. Lead list: keep current query params; make pagination, search, and filters obvious; show owner and `leadStatus` on each row.
2. Detail: timeline of stored activities; notes composer posting `{ text }` to `/notes`; follow-up today / upcoming / overdue using the existing endpoints.
3. Duplicate create: show the 409 as “this phone already exists” without a second lead.
4. Requirements block from fields already on the lead.
5. Hide edit, note, and assign actions the role cannot perform.
6. Loading, empty, and error states on those screens only.
7. Regression tests for list filters, notes contract (already present), follow-up list shape, and 409 duplicate create. Synthetic data only.

## Out of scope for 3A

SLA clocks, escalation, recycling policy changes, merge, multiple project enquiries, mandatory follow-up rules, scoring weight changes, workload allocation, schema/migrations, global visual redesign, live WhatsApp/email/calls.

## Acceptance mapping

| Criterion | How 3A will show it |
|-----------|---------------------|
| Create and duplicate handling | Existing create + 409; clearer client message |
| Authorized visibility | Unchanged permission helpers |
| Status transitions | No change to PATCH status values or check constraint |
| Notes and follow-ups | Existing routes exercised by tests |
| Search and filters | Same query contract; tests on filter params |
| Web and mobile contracts | No renamed JSON fields |
