# Concurrency and security tests

The PostgreSQL race matrix below is not executed. Phase 3B scenarios A–Z stay. Provider-only cases stay historical.

The corrected candidate adds thirty planned database tests. They are not executed: first null-to-timestamp escalation and missing-manager writes; later mutation of those timestamps; escalation before `due_at`; contact resolution without evidence; evidence without contact resolution; resolution before receipt; evidence replacement; evidence session, actor, lead, or observed-time changes; session episode or destination changes; unbound device; reopening a terminal session; detaching or transferring a call session; a legacy log without a session id staying Level 0; one operational row for one explicit session id; inbox delete keeping delivery; one notification on missing-manager recovery; late contact against the scheduler in both orders; receipt equal to `due_at` classified late; zero duration and positive-duration technical failure not resolving; A-to-B-to-A isolation; SQL and Drizzle name parity; a failed migration leaving journal idx 73; and the existing Phase 3B PostgreSQL regression.

Phase 3C.1R ran unit tests only. Those tests mock the native module. They do not prove OEM call types on a handset. Passed: missing module, permission denied, read failure, no match, ambiguous match, zero and positive outgoing durations, Indian and international number matching, no automatic row for an unverified read, broad sync disabled, authenticated bulk discard, unauthenticated bulk rejection, forged version header still discarded, no phone number in the route response or console spies, `combinedCallStats`, `incentiveMath`, leaderboard rank, follow-up unit tests, and `authSecurity`. Not executed: the two-connection matrix, physical Android, Expo Go call-log proof, EAS, and the full monorepo suite.

PostgreSQL races use two connections, the real service, a barrier, and `pg_stat_activity` when a lock wait is the proof. Both orders swap who takes the lead lock first. A rolled-back transaction leaves no session, evidence, `call_records` row, or notification.

| Cases | Expected committed result |
|-------|---------------------------|
| 1–4 schedule never enabled, enable then disable, disable then re-enable, activation preserved | `activated_at` stays. `enabled` follows the last write. `due_at` on old episodes stays |
| 5–7 inbox delete, retention delete, retry after delete | `notification_delivered_at` stays. A second insert does not commit. A failed insert rolls the delivery timestamp back |
| 8–11 more than 100 missing-manager episodes, recovery versus contact, reassignment, and disablement | Later episodes are selected after retry times move. No notification in the other three races if that other transaction commits first |
| 12–14 two call references, concurrent manual and automatic, old client without a session | One `call_records` row. The old client attaches only to the single open session |
| 15–18 long call, offline delay, reinstall, reused call-log id | A call that started inside `expires_at` can finish later. An old `_ID` on a new `agent_devices` row is outside the window. The same device row rejects a reused `_ID` |
| 19–22 forged version, personal number, identity mismatch, receipt under lock wait | Nothing is stored for the personal number. The trigger rejects a mismatched organization or lead. The waiter’s receipt is the post-lock clock |
| 23–32 zero, one, two, and three seconds, technical failure, missing log, incoming, ambiguous, duplicate, replay | Zero and the failures do not stop the timer. One and two seconds stop it and add no talk time. Three seconds stop it and add talk time once. Replay keeps the first receipt |
| 33 A to B to A | E1 evidence does not resolve E3 |
| 34–39 TCF, incentives, answered filter, Phase 3B exceptions, round-robin, three-day SLA | Existing formulas and jobs. One new answered row counts once |

Single-transaction failures do not need a second connection.
