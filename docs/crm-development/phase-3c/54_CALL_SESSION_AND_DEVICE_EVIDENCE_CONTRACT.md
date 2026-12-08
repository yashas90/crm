# Call session and device evidence

The server copies organization, actor, lead phone, and `assignment_episode_id` under the lead lock. The client does not supply them. `created_at` is `clock_timestamp()` after that lock.

`expires_at` is 15 minutes after creation. That is the last time a new dial may start. It is not the maximum length of a call. A call whose device start falls in `[created_at - 2 minutes, expires_at + 2 minutes]` can last up to 4 hours and still be accepted. Submission is accepted until `evidence_accept_until`, 7 days after creation, and the device start must still be inside that window. Those four numbers are technical defaults stored on the session so a later change does not require a new check constraint. A dial after `expires_at` needs a new session.

States: `authorized`, `superseded`, `expired`, `consumed`. The session does not insert `call_records`, talk time, incentives, or an escalation stop. One evidence row consumes it. Evidence names the session id. Two open sessions for the same number do not share one call-log id.

Acceptance and episode resolution are one transaction. `contact_receipt_at` is `clock_timestamp()` after the lead, session, and device share locks. A waiting transaction does not keep the earlier clock. If that wait crosses `due_at`, the class is `late`. A rolled-back insert leaves no receipt. A retry hits the unique keys and keeps the first receipt.

E1 evidence cannot update E3. The escalation guard requires the evidence session episode to equal the escalation primary key.
