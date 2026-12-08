# Lock order

No current code locks `escalation_schedules`. Future code uses this order. A path that locks the lead and then the schedule would deadlock and must not be added.

1. Insert the disabled schedule if missing, then `FOR SHARE` or `FOR UPDATE` on `escalation_schedules`.
2. Round-robin rule only inside the create transaction that already locks it before the lead exists.
3. Lead `FOR UPDATE`, ids sorted in a batch.
4. Unresolved exception, then site visit, only when this transaction updates them.
5. Escalation row for that episode, if this transaction reads or updates it.
6. Call session.
7. Device evidence.
8. `call_records` insert or update for that session.
9. Notification insert.

Enable, disable, and schedule edit take `FOR UPDATE` on the schedule and do not lock leads. Assignment and the job hold `FOR SHARE` until commit. Disablement that commits first wins. A timer or notification that commits first remains. `due_at` is not updated by a schedule edit. The dialer and any push run after commit. `started_at`, session `created_at`, and `contact_receipt_at` are `clock_timestamp()` after the locks they depend on, and they disappear if the transaction rolls back.

Phase 3B writers that only lock the lead, exception, and visit do not take the schedule lock. They do not need it until they also insert a timer. That insert is the compatible change, and it takes the schedule lock first.
