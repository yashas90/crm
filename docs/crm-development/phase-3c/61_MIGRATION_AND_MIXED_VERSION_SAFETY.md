# Migration and mixed-version safety

Prerequisite: migration 0073 is applied and old ownership writers are drained before episode-aware timers run. Tag to add later: `0074_personal_sim_calling`, journal idx 74. Hand-written SQL. Update the journal and the Drizzle snapshot in that same future change. Do not edit 0073.

`CREATE TABLE` locks the new names. `ALTER TABLE call_records ADD COLUMN` takes a short lock and does not rewrite rows. Feature flag stays false. Old `POST /api/calls/log` remains Level 0 and must not set `device_call_evidence_id`. Old bulk sync must stop being stored unless the number is an open session destination. Clients older than the next store release are rejected on that bulk route so they stop transmitting personal logs. New evidence clients send a session id. Offline retries after the upgrade use the unique keys. No backfill of episodes or evidence.

Before any new row exists, drop the new tables and the new column. After evidence or notifications exist, fix forward. Do not delete `call_records`, evidence, or notifications.

Checks before apply: journal head is 0073, `call_records` has no `call_attempt_session_id`. Checks after: tables exist, `enabled` is false, existing call counts are unchanged.
