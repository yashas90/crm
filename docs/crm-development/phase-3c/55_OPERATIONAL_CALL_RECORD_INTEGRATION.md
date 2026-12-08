# Operational call record integration

`call_records.call_attempt_session_id` is unique when set. That is the identity. Fuzzy phone-and-time matching is not the merge rule. Existing `excludeDuplicateCallRecordSql` stays for older rows that have no session.

| Arrival | Result |
|---------|--------|
| Positive-duration evidence first | One outgoing row. Duration stored as reported. Outcome and status go through `classifyCall` and `answeredCallFilter`. At least 3 seconds can count as connected. 1 or 2 seconds do not |
| Manual disposition first | One Level 0 row linked to the session. A later positive-duration payload updates that same row's duration if the session id matches. It does not insert a second row |
| Zero duration or missing log, then disposition | One Level 0 row. Timer unchanged |
| Duplicate submit or offline retry | Unique session id and unique `(agent_device_id, call_log_id)` leave the first receipt in place |
| Several calls to the same customer | Several sessions and several rows |
| Historical rows | Untouched. No backfill |

The disposition does not overwrite `device_call_evidence.duration_seconds`. Reports keep using `call_records` and the existing filters.
