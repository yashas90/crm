# Operational call record integration

The only link is `call_records.call_attempt_session_id`. Evidence does not store a call-record id. The unique index allows one operational row per session. The identity trigger rejects a different organization, lead, actor, or destination.

| Arrival | Result |
|---------|--------|
| Eligible evidence first, carrying the issued session id | One row. Duration 1–2 is missed / `no_answer`. Duration of at least 3 uses the existing answered mapping |
| Manual or automatic log carrying that same session id | The same row. The session id cannot be cleared or moved |
| Two submits with the same session id | One committed row. The loser waits, then updates or conflicts on the partial unique index |
| Any submit with no session id, including when one session is open | Level 0 insert. The server does not search for that session or copy its id |
| Zero duration, missing log, technical failure | No `call_records` row. There is no honest existing status for an unknown result |
| Previous-episode evidence | No new `call_records` row and no change to an existing one. It is not an operational count |
| Historical rows already stored | Untouched |

A Level 0 row and a later session-linked row can both exist. They are not merged. `excludeDuplicateCallRecordSql` only hides a two-second report duplicate. It is not identity. Before session-linked rows are counted in production, CRM dialers in use must be the build that sends the issued session id.
