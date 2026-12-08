# Migration and mixed-version safety

Prerequisite: migration 0073 is applied and old ownership writers are drained before episode-aware timers run. Tag to add later: `0074_personal_sim_calling`, journal idx 74, with the Drizzle snapshot. Do not edit 0073.

`CREATE TABLE` locks referenced `organizations`, `leads`, and `notifications` with `SHARE ROW EXCLUSIVE`. The nullable `call_records` column does not rewrite the table on PostgreSQL 16. Its foreign key is added `NOT VALID` and then validated. The feature stays false. No backfill.

Old `POST /api/calls/log` does not become evidence. Session attachment is not implemented in 3C.1R. A manual or measured automatic log stays a normal `call_records` insert. A forged app version does not change the bulk discard.

Phase 3C.1R: `POST /api/locations/call-logs/bulk` validates the body, then returns HTTP 200 with `inserted: 0`, `duplicates: 0`, and `skipped` equal to the item count. It does not insert, update `last_call_log_sync_at`, or log the phone numbers. The path stays exempt from the mobile version gate, so an old or forged version still reaches this discard. The current mobile client treats a 2xx response as success and advances its upload cursor, so the same batch is not retried forever. The next sync can still transmit newer rows. Those are discarded too. There was no separate offline payload queue. The new app deletes only the local cursor key `propninja_call_log_sync_cursor_ms`. That is not the phone's call history.

Ordinary CRM routes stay available. Manual call logging stays available. Device-log reports stop receiving new rows and must not be read as a genuine zero. Escalation stays disabled. Migration 0074 is not applied.

Before any new row exists, use the drop order in `60_EXACT_PERSONAL_SIM_SCHEMA_APPROVAL_CANDIDATE.md`. After evidence or a delivered notification exists, fix forward. Do not delete history.

Checks before apply: journal head is 0073 and `call_records` has no `call_attempt_session_id`. Checks after: tables exist, `enabled` is false, and existing call counts are unchanged.
