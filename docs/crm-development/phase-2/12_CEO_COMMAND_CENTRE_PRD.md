# 12 — CEO Command Centre PRD

## Intent

Single management cockpit aggregating **existing** report engines — avoid a second calculation layer.

## Metric ownership (source of truth)

| Domain | Metric examples | Authoritative source |
|--------|-----------------|----------------------|
| Sales | Bookings count/value, conversion | Units/booking + TCF services; REPORT funnel |
| Marketing | Leads, spend, CPL, CPB | Ingest + REPORT-002/007 (needs cost data) |
| Productivity | Calls, connected talk-time, visits | CALL-004 / REPORT-001 / VISIT — ADR-004 |
| Finance | Expected vs realized CP revenue, payouts | Proposed finance module; incentives tables |
| Projects | Leads/visits/bookings/revenue by project | Projects + reports |
| People | Active agents, attendance (future HRMS) | Users + tracking; HRMS later |

Asia/Kolkata business-day boundaries must follow **existing** report date helpers — do not invent parallel TZ logic.

## Existing vs proposed

**Existing:** analytics, reports (calls/leads/sources/funnel/team/revenue), leaderboard, performance pages.  
**Proposed:** unified CEO layout, forecast, profitability, ranking with drill-down to same APIs.

## Strategy

CONSOLIDATE REPORT-005 + fragmented dashboards into role-gated Command Centre; KEEP underlying APIs.
