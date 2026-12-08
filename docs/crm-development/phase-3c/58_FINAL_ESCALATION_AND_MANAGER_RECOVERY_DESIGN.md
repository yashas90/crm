# Escalation and manager recovery

Working time is unchanged: Asia/Kolkata, Tuesday–Sunday, `[10:00, 19:00)`, Monday off, 30 working minutes. Tuesday 09:00 is due Tuesday 10:30. Tuesday 18:45 is due Wednesday 10:15. Sunday 18:50 is due Tuesday 10:20. Sunday 19:00 and Monday 12:00 are due Tuesday 10:30. `started_at` is `clock_timestamp()` after the schedule share lock and the lead lock when `episodeReplaced` is true and the schedule is enabled. No backfill. Re-enable keeps `due_at` and keeps `activated_at`.

`escalated_at` means the first evaluation of a due episode. It is not the notification clock. If a manager qualifies, the same transaction sets `notification_delivered_at` and `escalation_manager_id`. If not, it sets `missing_manager_at` and `notification_retry_at`. Recovery does not change `escalated_at` or `missing_manager_at`.

D-3C-14 keeps a late contact on the due index until `escalated_at` is set. The index is `escalated_at` null and either unresolved or late `contact_attempt`. A timely contact, reassignment, unassignment, or archive is not selected. The scheduler is the only writer of the first notice. At most 100 per poll. While the schedule is disabled, the row stays unselected and `escalated_at` stays null.

The recovery index is unresolved rows with `missing_manager_at` set, no delivery, and `notification_retry_at` set, ordered by that timestamp, at most 100. A pass that still has no manager moves `notification_retry_at` forward. Technical default: 5 minutes, doubled each attempt, capped at 60 minutes. A late contact, reassignment, unassignment, archive, or disable clears that retry and does not send a recovery notice. If the first evaluation happens after late contact and no manager exists, store `missing_manager_at` and leave the retry null.

Before a recovery insert, re-check the enabled schedule, the current episode, lead eligibility, the absence of contact resolution, and the absence of `notification_delivered_at`. The stored manager id is not rewritten.

Insert the notification in that same transaction. Do not call `createNotification`. Push, WhatsApp, SMS, and email stay off. Deleting the inbox row sets `notification_id` null and leaves `notification_delivered_at`. The existing service marks rows read and does not delete them.
