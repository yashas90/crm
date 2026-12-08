# Notification idempotency and mixed-version safety

The one-notification transaction below still applies. A missing-manager row is not automatically notified when a manager appears later. That delivery is not authorized by D-3C-03. Provider and old-client rules are in `33_HYBRID_CALLING_MIXED_VERSION_SAFETY.md`. Schedule eligibility now takes `FOR SHARE`, as corrected in `29_CONFIGURATION_AND_GLOBAL_LOCK_ORDER_CORRECTIONS.md`.

## Transaction

Do not call `createNotification` in `apps/api/src/services/notificationService.ts` for this feature. That function inserts and then calls `sendPushNotification` before the caller can commit.

Inside the episode transaction, after the lead lock and the escalation row lock:

1. Re-read `enabled`, `deleted_at`, episode UUID, and `resolved_at`.
2. If disabled, archived, stopped, already escalated, or the UUID moved, commit no notification.
3. Resolve the manager. If none, set `missing_manager` and `missing_manager_at` and do not insert a notification.
4. `UPDATE ... SET escalated_at = clock_timestamp(), escalation_manager_id = $manager WHERE assignment_episode_id = $id AND escalated_at IS NULL RETURNING`.
5. If no row returns, stop.
6. `INSERT INTO notifications` with push not invoked. Store `notification_id`.

Failure at step 6 rolls back step 4. A crash before commit leaves `escalated_at` null. A retry after commit sees `escalated_at` set. The partial unique index on `notification_id` plus the `escalated_at IS NULL` predicate is the durable boundary. Redis and advisory locks are not that boundary.

This is one database commit. It is not exactly-once external delivery. External delivery is not authorized. Push stays off.

Missing-manager rows use their own partial index so the due batch of 100 is not filled with them. A later poll of at most 10 missing-manager rows may escalate one notification when a valid manager appears. That is the approved routing order becoming available. It does not notify every admin.

## Routing

At escalation time, after the lock: `reporting_to_id` if that user is active, role `manager` or `admin`, and `org_id` is the tenant; else `general_manager_id` under the same tests; else missing. The same user in both columns is one recipient. The stored `escalation_manager_id` is not rewritten if the link changes later. A change while the lock is held is visible after the lock, because the read happens then.

`settings:update` is not granted to manager or agent lists in `packages/types/src/permissions.ts`. Configuration writes stay on the admin role, which already bypasses permissions. No new permission.

## Release sequence, not executed

1. Feature disabled.
2. Drain old assignment writers, old call clients, and old workers.
3. Apply the approved migration. 0073's drain rule still applies first.
4. Deploy writers that rotate episodes and, when enabled, insert timers.
5. Confirm old `POST /api/calls/log` is not treated as verified.
6. Confirm one scheduler owner.
7. Confirm the escalation insert does not call push.
8. Confirm `enabled` is false.
9. An administrator enables it in a later, explicit decision.
10. Check that new episodes have rows and old episodes do not.

Before rows exist, drop the new tables. After rows exist, fix forward. Do not delete notifications or escalation history. Do not backfill episode UUIDs or timer starts.

An old writer that assigns without a timer leaves that episode untimed. An old call POST remains ineligible. Delayed mobile sync of `call_records` stays ineligible. Pending BullMQ jobs that only call the old log path do not stop timers.
