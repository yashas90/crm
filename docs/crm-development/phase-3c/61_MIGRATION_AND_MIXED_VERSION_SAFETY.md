# Migration and mixed-version safety

Prerequisite: migration 0073 is applied and old ownership writers are drained before episode-aware timers run. Tag to add later: `0074_personal_sim_calling`, journal idx 74. Do not edit 0073. Do not add a snapshot. This repository has only `0000_snapshot.json`, and `drizzle-kit migrate` does not read it.

The apply order is in `60_EXACT_PERSONAL_SIM_SCHEMA_APPROVAL_CANDIDATE.md`. The first approved execution is one `drizzle-kit migrate` transaction on an isolated disposable database, using ordinary `CREATE UNIQUE INDEX`. `CREATE INDEX CONCURRENTLY` is not in the candidate. The runner inserts `drizzle.__drizzle_migrations` in that same transaction. A statement error rolls the schema and the journal row back. `ADD COLUMN` holds `ACCESS EXCLUSIVE` until that transaction commits. `NOT VALID` then `VALIDATE` in the same transaction does not release it. A nullable column with no default does not rewrite `call_records` on PostgreSQL 16. The feature stays false. No backfill. This runner behavior is the published drizzle-orm 0.44 migrator contract. It was not executed in this batch, and `node_modules/drizzle-orm` was not present to re-read.

An evidence-aware `POST /api/calls/log` must carry the issued session id. A legacy body with no session id stays Level 0 even when one session is open. The server does not copy a session id onto it. Old automatic clients can therefore leave a Level 0 row beside a later session row. Do not count session-linked rows in production until those clients are replaced. A forged app version does not change the bulk discard.

Phase 3C.1R: `POST /api/locations/call-logs/bulk` validates the body, then returns HTTP 200 with `inserted: 0`, `duplicates: 0`, and `skipped` equal to the item count. It does not insert, update `last_call_log_sync_at`, or log the phone numbers. The path stays exempt from the mobile version gate, so an old or forged version still reaches this discard. The current mobile client treats a 2xx response as success and advances its upload cursor, so the same batch is not retried forever. The next sync can still transmit newer rows. Those are discarded too. There was no separate offline payload queue. The new app deletes only the local cursor key `propninja_call_log_sync_cursor_ms`. That is not the phone's call history.

Ordinary CRM routes stay available. Manual call logging stays available. Device-log reports stop receiving new rows and must not be read as a genuine zero. Escalation stays disabled. Migration 0074 is not applied.

Before any new row exists, use the drop order in `60_EXACT_PERSONAL_SIM_SCHEMA_APPROVAL_CANDIDATE.md`. After evidence or a delivered notification exists, fix forward. Do not delete history.

Checks before apply: journal head is 0073 and `call_records` has no `call_attempt_session_id`. Checks after: tables exist, `enabled` is false, and existing call counts are unchanged.
