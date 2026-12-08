# Migration and mixed-version safety

Prerequisite: migration 0073 is applied and old ownership writers are drained before episode-aware timers run. Tag to add later: `0074_personal_sim_calling`, journal idx 74, with the Drizzle snapshot. Do not edit 0073.

`CREATE TABLE` locks referenced `organizations`, `leads`, and `notifications` with `SHARE ROW EXCLUSIVE`. The nullable `call_records` column does not rewrite the table on PostgreSQL 16. Its foreign key is added `NOT VALID` and then validated. The feature stays false. No backfill.

Old `POST /api/calls/log` does not become evidence. If exactly one `authorized` session exists for that actor, lead, and destination, the server attaches that session id and does not insert a second row. Otherwise the legacy insert stays Level 0. A forged app version does not change this. The bulk route persists nothing. New clients send a session id. Offline retries use the unique keys.

Escalation stays disabled until 3C.1R is verified and the new writers are the ones creating timers.

Before any new row exists, use the drop order in `60_EXACT_PERSONAL_SIM_SCHEMA_APPROVAL_CANDIDATE.md`. After evidence or a delivered notification exists, fix forward. Do not delete history.

Checks before apply: journal head is 0073 and `call_records` has no `call_attempt_session_id`. Checks after: tables exist, `enabled` is false, and existing call counts are unchanged.
