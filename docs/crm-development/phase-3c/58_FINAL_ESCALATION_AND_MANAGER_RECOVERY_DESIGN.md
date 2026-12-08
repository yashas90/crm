# Escalation and manager recovery

Working time is unchanged: Asia/Kolkata, Tuesday–Sunday, `[10:00, 19:00)`, Monday off, 30 working minutes. Tuesday 09:00 is due Tuesday 10:30. Tuesday 18:45 is due Wednesday 10:15. Sunday 18:50 is due Tuesday 10:20. Sunday 19:00 and Monday 12:00 are due Tuesday 10:30. `started_at` is `clock_timestamp()` after the lead lock when `episodeReplaced` is true and the locked schedule is enabled. No backfill. Disablement creates no new timer and no new notification. Re-enable keeps `due_at`.

The job is separate from `slaBreachJob`, about every 60 seconds, at most 100 due rows, using the partial due index. Missing-manager rows use their own index, at most 10 per poll, so they do not fill the due batch. Postgres unavailable fails the job. Disabled scheduler mode does not start it. Delivery can be later than the deadline.

At processing time, after the locks: active same-organization `reporting_to_id`, else `general_manager_id`, else `missing_manager` and no notification. Recovery later sends one notification when a manager is eligible, the feature is enabled, the episode is current, the lead is not archived, no eligible contact exists, and `notification_id` is null. Reassignment, archive, unassignment, or resolution before that update sends nothing. The stored recipient is not rewritten. Reading or deleting the inbox row must not clear the escalation check. Do not purge the notification while the check still requires it.

Insert the notification in the same transaction as the escalation update. Do not call `createNotification`, because that function pushes unless `push` is false, and the push can start before commit. Push, WhatsApp, SMS, and email stay off.

Receipt classification uses D-3C-09. If a notification already exists and the receipt is earlier than `due_at`, the class is `timely_processed_late` and the notification stays.
