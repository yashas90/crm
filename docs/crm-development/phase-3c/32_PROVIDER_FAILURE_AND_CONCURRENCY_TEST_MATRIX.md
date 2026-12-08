# Provider failure and concurrency tests

Not executed. Scenarios A through Z and AA through AL in `21_FINAL_POSTGRESQL_CONCURRENCY_MATRIX.md` remain. Case P changes only in that a genuine no-answer is a later authenticated leg-2 `no-answer`, not a `call_records` row. `POST /api/calls/log` still does not resolve a timer.

PostgreSQL races use two connections, the real service functions, a gate, and `pg_stat_activity` when a lock wait is the proof. Both orders swap which connection takes the lead lock first. Provider cases use a fake adapter. Sandbox calls wait for phase 3C.1V and are not part of this documentation phase.

| Case | Paths | Expected committed state |
|------|-------|--------------------------|
| Two session creates | Both lock the lead | One `authorized` session |
| Session versus reassignment, reassignment first | Lead lock | Session `superseded`. No provider call. E1 timer `reassigned`. New episode has its own timer |
| Dispatch claim first, then reassignment | Lead lock | One provider call proceeds. Evidence, if any, stays on E1 |
| Lost connect response | Fake adapter returns unknown | `unknown`. No second `initiate` |
| Duplicate claim | Two workers | One row moves to `dispatching` |
| Callback before `Call.Sid` | Inbox insert, then accept | Inbox row does not resolve the timer until the Sid is bound and a fake GET matches |
| Duplicate callback | Same fingerprint | One inbox row. First `received_at` kept |
| Forged callback | Body only | Stored as unauthenticated. No evidence row |
| Out-of-order callback | Terminal then an earlier event | Terminal authenticated result stands |
| Delayed callback after E3 | A to B to A | Evidence episode is E1 |
| Replay of `evidence_bound` | Second GET | Still one evidence row |
| Expired `authorized` | Clock past `expires_at` | `expired`. No dial |
| Leg 2 null | Fake GET | No evidence. Technical, not contact |
| Leg 1 completed only | Fake GET | No evidence |
| Leg 2 `no-answer`, `busy` | Fake GET | One evidence row each, outcomes `no_answer` and `busy` |
| Customer rejection | No documented status | No evidence row |
| Leg `failed` | Fake GET | `technical_failure`. No evidence |
| Machine or not sure | Fake GET | No evidence |
| Same-user reassignment, delayed E1 evidence | `assignLead` | New episode. E1 evidence does not resolve it |
| Inbox before `due_at`, GET after | Lead lock | Inbox time is kept and is not the receipt. Receipt is the authenticated read. A forged early callback does not make a late GET timely |
| Evidence versus job | Both | One evidence row. Notification only if the job commits first and the receipt is not timely |
| Two workers, one episode | Escalation update | One notification |
| Notification insert throws | One transaction | `escalated_at` null |
| Crash before commit | One transaction | Retryable |
| Retry after commit | Second read | Still one notification |
| Disable versus assignment | Schedule lock | Disable first: no timer. Assignment first: timer remains |
| Disable versus notification | Schedule lock | Disable first: no notification. Notification first: it remains |
| Schedule edit versus assignment | Schedule lock | New snapshot on the new episode only |
| Missing-manager poll | Job | Sets `missing_manager`. Does not notify a later manager until a separate approval |
| Reconciliation after unknown | Bulk match | One Sid attaches. Two Sids leave `unknown` |
| Old `POST /api/calls/log` | Existing route | `call_records` only |
| Offline mobile event for an old episode | Same route | No timer change |
| Cross-organization GET | Account or numbers differ | No evidence |
| Second operational insert for one Sid | None in this design | Zero `call_records` rows from the verified channel |

Rows that throw inside one transaction do not need a second connection.
