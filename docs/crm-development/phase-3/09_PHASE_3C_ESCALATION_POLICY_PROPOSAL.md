# Phase 3C escalation policy proposal

Not implemented. Management approved the shorter D-LEAD-08 future-batch policy: 30 configured working minutes, a verified contact attempt stops the timer, an internal manager notification only, a new timer on reassignment, and no automatic reassignment. The event list below is not that approval. Map it to stored call rows during Phase 3C, and stop if a verified attempt cannot be distinguished.

## Proposed behavior

- Start a timer when a lead is assigned and `lead_status` is `new`.
- Measure 30 minutes with the existing working-hours settings. Do not hardcode office hours.
- Escalate to the assignee's manager by an internal notification.
- Do not reassign the lead.
- One alert per assignment episode.
- Clear the episode when a qualifying activity is stored.
- Reassignment starts a new episode.
- If no manager is stored, record the alert for an admin and do not guess a recipient.
- Do not backfill historical leads.
- Do not message the customer.

## Proposed qualifying activity

An answered or logged call, a completed site-visit update, or an explicit status change away from `new`. A note alone does not count. A failed or no-answer attempt does not count until management says otherwise.

## Reliability

Use the current `SCHEDULER_MODE` and the existing Redis and Postgres locks. Locks are not notification idempotency. Durable dedupe needs a stored episode key. That is a schema change and is not migrated here. Do not add the deferred outbox in this phase.

Holidays and weekly offs follow the existing working-hours configuration once that configuration is confirmed to include them. If it does not, stop and ask. Do not invent a calendar.
