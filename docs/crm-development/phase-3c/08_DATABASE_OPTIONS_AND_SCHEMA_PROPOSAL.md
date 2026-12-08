# Database options and schema proposal

Historical recommendation of two tables. The current candidate adds `call_attempt_sessions` and is in `19_EXACT_SCHEMA_APPROVAL_CANDIDATE.md`. It is not approved. `verified_at` is forced null because no writer can prove a call.

## Option A — reuse SLA and notifications only

`leads.sla_breached_at` is a 3-day inactivity flag. `notifications` has no unique episode key. There is no assignment start column. Option A cannot start a timer on a history-less episode, cannot ignore lazy init, and cannot guarantee one escalation per episode. Correctness fails. Rejected.

## Option B — columns on `leads` only

`assignment_started_at` and `escalated_at` on `leads` would describe only the current episode. A to B to A would overwrite the first escalation. Auditability fails. Rejected as the sole store.

## Option C — one lifecycle row per episode

Recommended. Smallest store that keeps history, a primary key for idempotency, and a due index. It does not replace SLA columns or notification rows.

| Criterion | Option C |
|-----------|----------|
| Correctness | Start exists only when this transaction allocates the UUID |
| Business rules | SLA, round-robin, duplicates, and exceptions stay on their current tables |
| Audit | Previous episodes remain |
| Episode integrity | Primary key is the copied UUID |
| Contact integrity | One stored event id. Source tables are not rewritten |
| Concurrency | Updated under the lead lock, then this row |
| Idempotency | Primary key plus `escalated_at is null` update |
| Query | Partial index on due rows |
| Migration | Two new tables. No backfill |
| Operations | One schedule row and one row per new episode after activation |
| Compatibility | Old writers that do not know the table simply do not insert rows. See mixed-version note |
| Rollback | Drop the new tables before any production rows exist. After rows exist, fix forward |
| Phase 4 | Rows are episode history a later report can read. No marketplace coupling |

## Proposed `escalation_schedules`

One row per organization. The product is single-tenant; the `org_id` column still matches `leads.org_id`.

| Column | Type | Null | Default |
|--------|------|------|---------|
| `org_id` | uuid | no | — |
| `timezone` | text | no | — |
| `windows` | jsonb | no | — |
| `version` | integer | no | 1 |
| `enabled` | boolean | no | false |
| `activated_at` | timestamptz | yes | — |
| `updated_at` | timestamptz | no | — |

`windows` is an array of `{ "day": 0-6, "start": "HH:MM", "end": "HH:MM" }` with `start < end` on the same calendar day. Overnight windows are not in this proposal. A check constraint cannot fully validate JSON shape. The API rejects a bad document before write, and a row with `enabled = true` is refused when `windows` is empty or `timezone` is blank.

Primary key: `org_id`. Foreign key: `organizations.id`.

## Proposed `lead_assignment_escalations`

| Column | Type | Null | Notes |
|--------|------|------|-------|
| `assignment_episode_id` | uuid | no | Primary key. Copied from the lead. No FK, because the UUID is not a row elsewhere |
| `org_id` | uuid | no | FK to `organizations`. Must equal the locked lead |
| `lead_id` | uuid | no | FK to `leads`. `ON DELETE RESTRICT` |
| `assignee_id` | uuid | no | Copy. No FK, so user delete is not blocked. Same pattern as exception `assigned_to_at_creation` |
| `started_at` | timestamptz | no | `clock_timestamp()` after the lead lock |
| `due_at` | timestamptz | no | `due_at >= started_at` |
| `schedule_version` | integer | no | |
| `schedule_snapshot` | jsonb | no | Intervals used to compute `due_at` |
| `stopped_at` | timestamptz | yes | |
| `stop_reason` | text | yes | `contact_attempt`, `reassigned`, `unassigned`, `archived` |
| `contact_event_source` | text | yes | `call_records` only, until a wider set is approved |
| `contact_event_id` | uuid | yes | |
| `contact_event_at` | timestamptz | yes | Server receipt, not client `started_at` |
| `escalated_at` | timestamptz | yes | |
| `escalation_manager_id` | uuid | yes | Copy. No FK |
| `missing_manager` | boolean | no | default false |
| `notification_id` | uuid | yes | FK to `notifications` `ON DELETE SET NULL` |
| `created_at` | timestamptz | no | Same clock as `started_at` |

Checks, all wrapped so unknown is not success (`IS TRUE`):

- `due_at >= started_at`
- `stopped_at` is null exactly when `stop_reason` is null
- When `stopped_at` is not null, `stopped_at >= started_at`
- When `escalated_at` is not null, `escalated_at >= started_at`
- `stop_reason` in the four values or null
- `contact_attempt` requires `contact_event_id` and `contact_event_at`
- Other stop reasons require those contact columns to be null
- `missing_manager` is true only when `escalated_at` is not null and `escalation_manager_id` is null
- A set manager id requires `escalated_at` not null and `missing_manager` false

Indexes:

- Primary key on `assignment_episode_id`
- `(lead_id, started_at desc)`
- Partial `(due_at, assignment_episode_id)` where `stopped_at is null and escalated_at is null`

PostgreSQL unique indexes do not treat nulls as equal. That is why the episode UUID is the primary key rather than a nullable payload key.

## Drizzle sketch

```ts
export const escalationSchedules = pgTable("escalation_schedules", {
  orgId: uuid("org_id").primaryKey().references(() => organizations.id),
  timezone: text("timezone").notNull(),
  windows: jsonb("windows").$type<Array<{ day: number; start: string; end: string }>>().notNull(),
  version: integer("version").notNull().default(1),
  enabled: boolean("enabled").notNull().default(false),
  activatedAt: timestamp("activated_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
});
```

The escalation table declaration belongs in the same schema file only after approval. Match the column list above. Do not generate it with `drizzle-kit` from a stale snapshot.

## Migration journal

A future hand-written `packages/db/migrations/0074_*.sql` would append one `meta/_journal.json` entry. This phase does not add that file. Existing databases gain empty tables. No `UPDATE` of historical leads. No episode backfill.

`CREATE TABLE` takes a brief lock on the new names only. It does not rewrite `leads`.

## Mixed-version writers

An old API that assigns leads will not insert escalation rows. Those episodes have no timer. That is acceptable only while the feature is disabled. Enabling the feature requires the episode-aware writer and the escalation insert to ship together, after migration 0073's own cutover rule is already satisfied. Do not enable escalation on a writer that still assigns without episode rotation.

Rollback before operational rows: drop the two tables. After managers have notifications, fix forward. Do not drop `notifications` rows that users have read.

## Initialization and activation

`enabled` defaults false. `activated_at` is set when an administrator turns the feature on. Inserts happen only when `enabled` is true, `activated_at` is at or before the post-lock clock, and `episodeReplaced` is true. Lazy initialization does not insert. Disabling stops new inserts and stops the job from setting `escalated_at`. Open rows keep their `due_at`. What the job does on re-enable is decision D-3C-06. The recommended behavior is to resume the same `due_at` values.
