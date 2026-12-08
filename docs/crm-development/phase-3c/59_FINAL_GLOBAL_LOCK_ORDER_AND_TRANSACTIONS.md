# Lock order

1. Insert the disabled schedule if it is missing, then `FOR SHARE` or `FOR UPDATE` on `escalation_schedules`.
2. Round-robin rule only inside the create transaction that already locks it before the lead exists.
3. Lead `FOR UPDATE`.
4. Unresolved exception, then site visit, only when this transaction updates them.
5. Escalation row for that episode.
6. `agent_devices` `FOR SHARE` when evidence checks the installation. No foreign key, so user delete can still cascade the device row. This lock is after the lead lock. The dialer is not open.
7. Call session.
8. Device evidence.
9. `call_records`.
10. Notification insert.

Enable, disable, and schedule edit take `FOR UPDATE` on the schedule and do not lock leads. They do not change `activated_at` once set, and they do not change existing `due_at`. Assignment and the job hold `FOR SHARE` until commit.

`started_at`, session `created_at`, and `contact_receipt_at` are `clock_timestamp()` after the locks they depend on. `escalated_at` is the clock after the job holds the schedule share and the escalation row. Recovery uses a new clock for `notification_delivered_at` only.

No database lock is held while the dialer is open, and no network call runs inside the transaction. Phase 3B writers that do not insert a timer do not take the schedule lock. The future timer insert takes it first.

Session organization, lead, actor, episode, destination, device, installation, and the three deadlines do not change after insert. The device id is required at insert. It is not a foreign key, so a later user delete can still cascade `agent_devices` without deleting the session. Current-episode evidence is inserted while the session is `authorized`, and the session is marked consumed only after that insert. Previous-episode evidence is inserted after the session is superseded, expired, or consumed. That insert does not lock the current escalation, does not link `call_records`, and does not insert a notification. A trigger `SELECT` does not lock those rows. The service locks them. A call row's session id, once set, cannot be cleared or moved. The isolated migration is one transaction, documented in `60_EXACT_PERSONAL_SIM_SCHEMA_APPROVAL_CANDIDATE.md`. `ADD COLUMN` holds `ACCESS EXCLUSIVE` until that transaction commits.
