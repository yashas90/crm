# Schema and policy decisions

No migration was created or executed.

## Why the current schema cannot store an exception

A durable exception must identify the lead, the actor, a nonblank reason, and a lifecycle. The existing fields do not do that:

- `leads.notes` is a free-text customer note.
- `leads.custom_fields` is an unstructured bag and would hide the reason from audit and review.
- `leads.close_reason` and `close_reason_note` belong to a closed outcome.
- `site_visits.next_action` is visit outcome text, not a lead-level exemption.

Using any of those fields would misrepresent existing data. Phase 3B therefore rejects both a blank reason (`EXCEPTION_REASON_REQUIRED`) and a nonblank reason (`EXCEPTION_NOT_SUPPORTED`). The submitted text is not written.

## Proposed table, not approved

`lead_follow_up_exceptions`

| Column | Type | Constraint |
|--------|------|------------|
| `id` | uuid | primary key |
| `org_id` | uuid | not null, references `organizations` |
| `lead_id` | uuid | not null, references `leads` |
| `recorded_by` | uuid | not null, references `users` |
| `reason` | text | not null, `char_length(btrim(reason)) > 0` |
| `applies_to` | text | not null, check constraint deferred until the lifecycle is decided |
| `created_at` | timestamptz | not null, default now |
| `expires_at` | timestamptz | nullable until expiry is decided |
| `invalidated_at` | timestamptz | nullable |
| `invalidation_reason` | text | nullable |
| `assignee_at_recording` | uuid | nullable, references `users` |

Indexes, if approved later: `(org_id, lead_id, created_at desc)` and a partial index where `invalidated_at` is null. No index was created.

Authorization would reuse `canEditLead` to insert and `canViewLead` to read. The insert would also write the existing audit event for the acting user. Rollback is dropping the new table. Existing rows would not change.

## Unresolved lifecycle

These questions are not answered by a default:

- Does one exception cover a single qualification or completion, or a longer period?
- Does an exception expire?
- What invalidates it: a new follow-up, a visit, a status change, or an explicit action?
- Does it remain valid after the lead is reassigned?

Until those answers exist, the product does not grant a permanent exemption.
