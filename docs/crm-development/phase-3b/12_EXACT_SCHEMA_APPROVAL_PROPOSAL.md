# Exact schema approval proposal

The SQL in the earlier revision of this file is withdrawn. It used `resolved_by` with `ON DELETE SET NULL` and a check that required that column for human closes. Those two rules cannot both hold.

The approval candidate is `15_FINAL_SCHEMA_APPROVAL_CANDIDATE.md`. That file has the corrected Drizzle declaration and the full `CREATE TABLE` statement. This file records the corrections so the old column list is not reused.

## What changed from the previous proposal

- Minimum duration is 1 elapsed hour. The database check allows only whole hours from 1 through 168.
- `created_at` has no default. The application sets it from the post-lock clock.
- `resolution_actor` is the one added column. Values are `user` and `system`.
- User ids are not foreign keys. User hard-delete would either be blocked by `RESTRICT` or would erase attribution with `SET NULL`. The insert checks the user. The uuid stays after the user row is gone.
Superseded for foreign keys: document 15 stores `assignment_episode_id` as a copied UUID, not a foreign key to `lead_assignments`. The lines below that still say `assignment_id` are the earlier candidate.

- `org_id`, `lead_id`, and `assignment_id` remain foreign keys. `assignment_id` is `ON DELETE RESTRICT`. Lead and organization are `ON DELETE NO ACTION`.
- Resolution reasons are `reassigned`, `follow_up_scheduled`, `site_visit_scheduled`, `expired`, `status_changed`, and `lead_archived`.
- The `org_id` index is removed. No expiry index is added. The partial unique index remains `WHERE resolved_at IS NULL`.
- Cross-lead and cross-organization matches are transaction checks. Existing tables do not have the composite unique keys those foreign keys would need, and this migration does not add them.

The candidate is not approved as a migration and was not executed.
