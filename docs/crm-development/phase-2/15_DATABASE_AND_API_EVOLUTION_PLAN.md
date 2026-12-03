# 15 — Database and API Evolution Plan

## Baseline

- **92 tables**, **73 migrations** verified on disposable DB (Phase 1C).
- Authoritative schema: `packages/db` Drizzle.
- **No migrations in Phase 2.**

## Ownership of shared data

| Domain | Authoritative tables | API owners |
|--------|----------------------|------------|
| Identity | `users`, auth sessions | `/api/auth`, `/api/users` |
| Leads | `leads`, activities, assignments, imports, ad_leads | `/api/leads`, meta/portal |
| Calling | `call_records`, agent/contact logs, pool | `/api/calls`, calling-data, reports |
| Visits | `site_visits`, zones, reminders, feedback | `/api/site-visits` |
| Inventory | `projects`, `project_units`, documents | `/api/projects`, bookings routes |
| Comp | TCF, incentives, appraisals, approvals | `/api/tcf`, incentives, approvals |
| Comms | whatsapp_*, email_logs, templates | WA/SMS/email routes |
| Tracking | agent_locations, devices, settings | `/api/locations` |

## Module → schema impact (proposed later)

| Module | Reuse | Likely extensions (future approval) | Complexity |
|--------|-------|-------------------------------------|------------|
| Leads 2.0 | leads* | SLA clocks, merge audit, score explain JSON | Low–Med |
| Exotel | call_* | provider_call_id unique, recording refs | Med |
| Marketing | facebook_*, ad_leads | spend snapshots, attribution windows | Med |
| Comms | whatsapp_* | consent, inbox assignment; **outbox** | Med–High |
| Projects | projects/units | developer, price_history, payment_plans, RERA | Med |
| Visits | site_visits | confirmation states, credit links | Low |
| Bookings | units + docs | optional `bookings` header entity | High (careful) |
| HRMS | users | employees ext, leave, attendance, payroll | High |
| Finance | new + TCF | agreements, invoices, receivables | High |
| CEO | none new calc | materialized views optional | Low–Med |
| AI | new | transcripts, model runs, consent flags | Med |

## Principles

- No duplicate employee/lead/customer/project/booking SoRs.
- Historical call durations immutable.
- Indexes/constraints for new unique provider IDs and idempotency keys.
- Retention: tracking + recordings + transcripts need explicit policies.
- Web/mobile continue same REST contracts; additive fields preferred.

## Outbox

See `phase-1c/06_DURABLE_OUTBOX_DECISION.md` — schema approval separate.
