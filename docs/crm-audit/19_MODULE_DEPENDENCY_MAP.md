# 19 — Module Dependency Map

## Critical shared cores

| Core | Dependents |
|------|------------|
| `leads` + `users` | Almost everything |
| `call_records` / call metrics | Reports, dashboard, mobile dialer, SLA signals |
| `projects` / units | Leads, visits, bookings, TCF |
| `site_visits` | Calendar, tracking check-in, WhatsApp links, Google Calendar |
| Auth/JWT | All authenticated APIs |
| R2 documents | Lead/project docs, booking PDFs |
| Meta ingest | Leads, assignment, CAPI |
| Contact pool | Agent calling, reports, DNC |

## High-risk change areas

1. `loadCombinedCallEvents` / `combinedCallStats` — report truth
2. `leadService` phone/dedupe/assign — data integrity
3. Auth middleware order — security boundary
4. Job orchestrator — duplicate side effects
5. User delete cascade — orphan/FK risk
6. Mobile CallLog native module — talk time accuracy

## Independent-ish modules

- Leaderboard UI (still reads closures/incentives)
- Message templates CRUD
- Pipeline stage settings (still maps to lead status)

## Regression hotspots when changing leads

Assignment rules, import, Meta ingest, calling reports, SLA, tasks follow-ups, site visits, WhatsApp lead convert.
