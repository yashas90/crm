# Concurrency and security tests

Not executed. Phase 3B scenarios A–Z stay. Provider-only cases in `32_PROVIDER_FAILURE_AND_CONCURRENCY_TEST_MATRIX.md` stay historical and are not part of this implementation plan.

PostgreSQL races use two connections, the real service, a gate, and `pg_stat_activity` when a lock wait is the proof. Both orders swap who takes the lead lock first. A rolled-back transaction leaves no session, evidence, `call_records` row, or notification.

| Cases | Expected |
|-------|----------|
| 1–2 session auth | Owner gets one `authorized` session. Another user gets none |
| 3–6 reassignment, A to B to A, same user, history-less | Evidence stays on the original episode. New episode is not stopped |
| 7–15 direction, missing log, permission, unknown type, ambiguous, zero, positive, technical failure | Only one outgoing positive-duration match sets evidence eligible and one `call_records` row |
| 16–25 forged duration or time, duplicate, replay, several calls, several devices, reinstall, `_ID` reuse, offline, expiry | Forged fields ignored. First receipt kept. Reused `_ID` on the same device rejected. Expired session rejected |
| 26–31 manual then evidence, evidence then disposition, concurrent insert | One `call_records` row. Talk time, TCF, and incentive counts do not double |
| 32–34 personal number, old bulk client, other organization | Row not stored |
| 35–39 receipt before, equal, and after `due_at`, processed late, evidence versus job | Equality is late. Late processing keeps a timely receipt and the notification |
| 40–42 two workers, notification rollback, retry after commit | One notification |
| 43–46 missing-manager recovery versus reassignment, contact, disable | At most one notification, and none if the episode changed, contact won, or disablement committed first |
| 47–49 schedule and disablement | New episodes snapshot the new schedule. Old `due_at` stays. Disablement first creates nothing |
| 50–54 user delete, archive, Phase 3B exception, round-robin, three-day SLA | Evidence remains. SLA job and round-robin formula unchanged |

Single-transaction failures do not need a second connection.
