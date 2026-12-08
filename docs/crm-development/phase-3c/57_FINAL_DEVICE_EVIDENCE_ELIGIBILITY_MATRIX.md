# Device evidence eligibility

D-3C-13 is approved. Option B is not active.

These are different questions.

| Question | Rule |
|----------|------|
| Escalation | Outgoing, duration greater than 0, one unmatched call-log id, current episode, same organization, executive, and installation, destination match, no technical failure |
| Operational `call_records` | That same eligible row becomes one session-linked row. Zero duration, missing log, and technical failure do not. A later manual disposition may add one Level 0 row with an existing outcome |
| Answered-call metric | Existing `answeredCallFilter`. Duration at least `MIN_TALK_SECONDS` (3), status not missed, rejected, or failed, and not an explicit non-answer token |
| Talk time | `connectedTalkTimeFilter`, which is the answered filter. Ring time is not added |
| TCF and incentives | `incentiveMath` does not read `call_records` or `agent_call_logs`. A new row changes them only if an existing report input already counts that answered row once |

| Case | Evidence | Call row | Stops timer | Answered | Talk time |
|------|----------|----------|-------------|----------|-----------|
| No log, permission denied, read error, module missing, ambiguous | 0 | 0 | No | No | 0 |
| Outgoing, 0 seconds | 1, reason `zero_duration` | 0 | No | No | 0 |
| Outgoing, 1 or 2 seconds, all checks pass | 1, eligible | 1, missed / `no_answer` | Yes | No | 0 |
| Outgoing, 3 or 60 seconds, all checks pass | 1, eligible | 1, completed / `answered` | Yes | Yes, once | That duration, once |
| Technical failure, any duration | 1, reason `technical_failure` | 0 | No | No | 0 |
| Incoming, missed, rejected, unknown type | 1, matching reason, if the destination is the session destination | 0 | No | No | 0 |
| Previous episode | 1, reason `previous_episode` | 1 only when duration is at least 1 and the session has no row yet | No | Only if that one row passes the 3-second filter | Same filter, once |
| Manual disposition carrying the issued session id, then evidence | 1 if a log row qualified | 1, same session id | Only if the evidence is eligible | The final mapped outcome | Once |
| Manual disposition with no session id, then evidence | 1 if a log row qualified | Level 0 row plus one session row | Only the session row, and only if the evidence is eligible | Not merged. Cut over old auto-log clients before counting both | Each row under the existing filter |
| Evidence, then a disposition carrying the same session id | 1 | That same row. The session id stays | Unchanged by the disposition | Disposition cannot add a second answered credit | Once |

A mismatched personal number is rejected before insert.
