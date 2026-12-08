# Test and acceptance matrix

The named future cases are in `21_FINAL_POSTGRESQL_CONCURRENCY_MATRIX.md`. None were executed in this documentation phase. Case P cannot pass with the current call writers.

Not executed. Mandatory integrity failures in a later implementation phase are development blockers. They are not production-only deferrals.

| Case | Class | Gate |
|------|-------|------|
| Due at exactly 30 working minutes, and one minute before | Unit for the calendar function. Integration against PostgreSQL for the stored `due_at` | Development |
| Open interval, outside hours, 10 minutes before close, weekly off, exact open, exact close | Unit | Development |
| Holiday, break, overnight, per-employee shift | Not in v1 unless the decision register adds them | Decision, then unit |
| Missing or empty schedule | Integration. Feature stays off. Job escalates nothing | Development |
| Schedule version change | Integration. Open row keeps `due_at` | Development |
| `call_records` completed for this assignee and episode | Integration | Development, after the contact decision |
| Missed, rejected, failed | Integration only if approved | Decision |
| Note, status change, dialer tap, unmatched `agent_call_logs` | Integration. Timer stays open | Development |
| Previous owner, previous episode, event after reassignment | Integration | Development |
| Delayed receipt after `escalated_at` | Integration. Row kept | Development |
| Duplicate `call_records.id` | Integration | Development |
| Reassignment, same-user explicit, history-less | Integration plus the existing episode tests | Development |
| Lazy init | Integration. No new escalation row | Development |
| Contact versus escalation, both orders | PostgreSQL concurrency with a lock wait | Development |
| Two workers, retry after commit, failure before commit, notification failure | PostgreSQL concurrency | Development |
| Manager present, manager missing, manager inactive | Integration | Development |
| Late contact does not delete `escalated_at` | Integration | Development |
| Archive versus job | PostgreSQL concurrency | Development |
| Agent, manager, admin, forged body | API | Development |
| SLA job and `sla_breached_at` unchanged | API regression | Development |
| Round-robin cursor and duplicate 409 | API regression | Development |
| Phase 3B exception suite | Existing pg tests | Development |
| Manager centre and lead countdown | Browser, light and dark, desktop and a real narrow viewport | Production release for the visual pass. The API contract behind them is a development gate |
| Mobile countdown and inbox row | Native runtime | Production release for the device pass. Jest is not that pass |

## Development acceptance, later

The calendar unit tests, the PostgreSQL concurrency pairs, the contact matrix that management has approved, routing, dedupe, SLA regression, round-robin regression, and Phase 3B regression are all required before development acceptance of Phase 3C. A missing concurrency or security case is not moved to the production list.

## Production release gates

Native mobile runtime, responsive browser verification, Linux standalone build, full monorepo suite, 100,000-lead benchmark, production-like load, refresh rate-limit policy, live duplicate form, and mixed-version writer cutover remain the existing blockers. Phase 3C adds no permission to skip them. Enabling escalation in production also requires the feature flag, the approved schema, and the episode-aware API to be deployed together.
