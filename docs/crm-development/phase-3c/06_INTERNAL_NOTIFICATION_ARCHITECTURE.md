# Internal notification architecture

The durable rule is unchanged: one escalation row per episode, notification inserted in the same transaction, push not called. The exact steps are in `22_NOTIFICATION_IDEMPOTENCY_AND_MIXED_VERSION_SAFETY.md`. Contact evidence cannot complete that stop path yet.

## Verified persistence

`notifications` in `packages/db/src/schema/index.ts`:

| Column | Notes |
|--------|-------|
| `id` | UUID primary key |
| `user_id` | Required FK to `users` |
| `type` | Text. Constants in `apps/api/src/services/notificationService.ts` `NOTIFICATION_TYPES` |
| `payload` | JSON. SLA dedupe reads `payload->>'leadId'` |
| `is_read` | Default false |
| `created_at` | Default `now()` |

Indexes: `(user_id, created_at desc)` and `(user_id, is_read)`. No unique constraint on type plus lead plus episode.

`createNotification` inserts a row and, unless `options.push === false`, calls `sendPushNotification` in `apps/api/src/lib/pushNotifications.ts`. Escalation must pass `push: false`. External push is out of scope.

Read path: `apps/api/src/routes/notifications.ts`. Web bell: `apps/web/src/components/layout/notification-bell.tsx`. Mobile: `apps/mobile/src/screens/NotificationsScreen.tsx` and `apps/mobile/src/hooks/use-notifications.ts` (`GET /api/notifications`, `POST /api/notifications/mark-read`).

SLA dedupe is a lookup, not a constraint. Two workers can both observe absence and both insert. That is not exactly-once delivery.

There is no retention job on `notifications` in the paths reviewed. Rows remain until something else deletes them. Read state is `is_read` for that user only.

## Why the notification table cannot be the uniqueness boundary

A unique index on an expression of `payload->>'assignmentEpisodeId'` would couple a display inbox to the lifecycle and would still allow a null payload to bypass a partial unique index when the expression is null. `NULL` in a unique index does not collide in PostgreSQL. A missing JSON key would therefore allow duplicates.

## Proposed boundary

One row in `lead_assignment_escalations` per `assignment_episode_id`. That primary key is the `lead_id + assignment_episode_id` boundary, because the episode UUID is unique and the lead id is stored on the same row.

The job sets `escalated_at` and inserts the notification in one database transaction, then stores `notification_id`. If the insert fails, the timestamp rolls back. A retry sees `escalated_at` null and tries again. A retry after commit sees `escalated_at` set and does not insert a second notification.

This is durable dedupe of the escalation record. It is not a claim of exactly-once push. Push is disabled for this type.

The inbox remains the existing `notifications` table so the manager uses the current bell and the mobile list. No WhatsApp, SMS, email, or customer notification is added.
