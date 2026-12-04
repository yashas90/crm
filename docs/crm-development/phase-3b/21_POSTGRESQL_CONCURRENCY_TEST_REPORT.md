# PostgreSQL concurrency test report

Executed on `127.0.0.1:5434` / `propninja_phase3a_test`.

Executed:

- Lead-row lock overlap, observed through `pg_stat_activity`.
- History-less A to B to A through `leadService.assignLead`. Episodes were distinct. History grew only for the history-enabled call.

Not executed as named scenarios A through S and U through Z. Those cases are specified in document 15. This batch did not run both orders for exception-versus-reassignment, follow-up, visit, expiry-while-waiting, round-robin cursor rollback, user deletion, or notification regression on independent connections.

Concurrency for the full matrix is not verified.
