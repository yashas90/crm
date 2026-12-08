# Revised calling and escalation schema proposal

Not migration 0074. No SQL file is added. Full `CREATE TABLE` text is withheld because the D-3C-02 trust choice is not made. Emitting approvable SQL now would repeat the mistake of treating an unresolved evidence rule as a schema.

## What stays

- `call_records` remains the operational log for manual and automatic dispositions. It is not marked verified. D-3C-08's instruction not to backfill verification still applies.
- `leads.assignment_episode_id` is the episode key. A call session copies it. Later updates to the lead do not rewrite the session.
- `agent_call_logs` stays the tracking store it is today. It is not the escalation evidence store. New evidence must not be written there by default, because that table is fed by an unfiltered device sync.
- Talk-time, TCF, incentives, and the existing daily and monthly reports keep their current definitions. Duplicate operational rows are reconciled by the existing `excludeDuplicateCallRecordSql` path. A device evidence row is not a second `call_records` row unless D-3C-11 is later approved.
- The working-time rules in D-3C-01 and D-3C-04 through D-3C-07 stay. The provisional escalation tables in `30_REVISED_EXACT_SCHEMA_APPROVAL_CANDIDATE.md` remain historical and provider-shaped. `telephony_provider_events` and Exotel column names are not part of the primary SIM design.

## What a later approval would add

Only if Mode B is approved, two stores are the minimum. They are candidates, not a migration.

Call-attempt session: server id, organization, lead, executive, copied episode id, destination digits, created at the server clock, expiry, state (`open`, `matched`, `unmatched`, `expired`, `cancelled`), optional device install id. Insert does not set a contact receipt.

Device call evidence: session id, organization, executive, device install id, call-log id, type, start timestamp from the device, duration seconds, last-10 destination, optional phone-account id, match result (`matched`, `ambiguous`, `missing`, `rejected`), server receipt time. Unique on organization, executive, device install id, and call-log id. The match result is not the executive's disposition.

Escalation schedule and lifecycle tables are still required for the 30-minute engine itself. They are not created by this calling redesign. Their earlier SQL stays unapproved. A contact column on that lifecycle may point at a device evidence id only after Mode B is approved. It must stay null for Level 0 and Level 1.

User delete must not be blocked by these rows, matching the follow-up exception choice of no user foreign key. Lead delete stays restricted while a session exists. Organization mismatch is rejected in the same transaction that locks the lead.

Drizzle models are not added to `packages/db` in this phase.
