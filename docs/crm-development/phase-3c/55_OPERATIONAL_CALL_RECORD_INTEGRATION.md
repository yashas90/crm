# Operational call record integration

The only link is `call_records.call_attempt_session_id`. Evidence does not store a call-record id. The unique index allows one operational row per session. The identity trigger rejects a different organization, lead, actor, or destination.

| Arrival | Result |
|---------|--------|
| Eligible evidence first | One row. Duration 1–2 is missed / `no_answer`. Duration of at least 3 uses the existing answered mapping |
| Manual log first, while exactly one session is `authorized` for that actor, lead, and destination | The server sets the session id. A later evidence update changes that same row |
| Two submits at once | One committed row. The loser waits, then updates or conflicts |
| Old client, no session id, no single open session | Existing Level 0 insert. It is not escalation evidence |
| Old client while one session is open for that destination | Attach to that session. Do not insert a second row |
| Zero duration, missing log, technical failure | No `call_records` row. There is no honest existing status for an unknown result |
| Historical rows | Untouched |

`excludeDuplicateCallRecordSql` stays for rows that have no session. It is not the merge rule for new evidence.
