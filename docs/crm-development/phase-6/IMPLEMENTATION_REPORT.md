# Phase 6 implementation report

**Classification:** PHASE 6 COMPLETE — CONDITIONAL LOCAL ACCEPTANCE — READY FOR PHASE 7

**Branch:** `phase-6-site-visit-management`  
**Baseline:** `68bf08389b27ec494abdbdfe3d1321fc19f2bec5`  
**Implementation commit:** `7b12f74aa61cae885fecea7015a36f523ebe79ea`  
**Schema change:** none. Migrations `0000` through `0076` were not edited and no new SQL was executed.

## Reused

Site visit create, update, calendar, today, summary, public customer confirmation, reminder jobs, checkout, overlap rejection, lead follow-up, personal SIM calling, and the Phase 4A target resolver stayed in place. The Phase 5 project catalogue remains `projects.builder_name` plus project name. Presets of 2 completed visits a day and 20 a month stay optional and are not assigned automatically.

## What shipped

Scheduling still accepts an existing lead, project, assigned executive, date, time, meeting location, and remarks. The schedule dialog lists other visits on that day. The existing same-day overlap response stays `409 VISIT_OVERLAP`. No new block was added for multiple visits.

Manual confirmation is `PATCH` with `{ "confirm": true }`. It sets `confirmed_by_client` and `confirmed_by_client_at` and leaves status at `scheduled` or `reminder_sent`. A second confirmation is idempotent. Scheduling, reminder delivery, and opening a calendar invitation do not set the flag. The existing public customer confirmation still sets the same flag. There is no `confirmed` database status.

Open visits can move to the existing statuses, including `completed`, `cancelled`, `no_show`, and `rescheduled`. Reasons stay in `outcome`, `outcomeNote`, and `notes`. A completed, cancelled, no-show, or rescheduled visit rejects a later status or schedule change with `409`. Remark corrections on that visit remain allowed. Completing an already completed visit does not run completion automation again. Checkout returns immediately when the visit is already completed. A completed visit does not mark a lead won and does not create a booking.

Cancelled, rescheduled, and completed visits still go through the existing follow-up close and next-action rules. No second follow-up store was added.

The calendar keeps day, week, and month views. Saturday and Sunday are highlighted. Monday stays manageable. Individual targets still treat Monday as the weekly off, so Monday actuals stay visible without the mandatory daily comparison. Filters cover executive, project, status, today, upcoming, awaiting confirmation, confirmed, weekend, rescheduled, and missed. The default API month is Asia/Kolkata. The on-screen grid uses the browser's local month and week.

The sales workspace shows today's scheduled visits, awaiting confirmation, completed today, missed this month, follow-up gaps, and upcoming weekend visits. Daily and monthly achievement still come from `resolveEmployeeTargets`. Only `status = completed` increments the visit actual. Scheduled, cancelled, rescheduled, and no-show visits do not.

Managers and admins see period totals on the visit page: scheduled rows, completed, completion rate, cancellation rate, no-show rate, rescheduled, repeat customers, executive completed visits, and project completed visits. The denominator is every visit whose visit date is inside the selected range, capped at 500 rows. `bookingConversion` is null. The existing target screen remains the daily and monthly achievement view and stays inside the reporting line. Admins remain organization-wide. An executive list ignores another executive id. A manager request outside the reporting line is `403`.

Mobile visit cards show confirmation pending, and the detail sheet can confirm through the same API. Completion still uses the existing online update. No offline completion and no new GPS requirement were added.

## Database

Isolated cluster `127.0.0.1:5434`. Database `propninja_phase6_test`, owned by `propninja_test_runner`. The PostgreSQL check asserted `current_user`, `current_database`, and port `5434`, then rejected status `confirmed` on `site_visits_status_check`. Existing migrations through `0076` were applied. Synthetic seed loaded. `propninja_phase4a_test` and `propninja_phase5_test` were not modified. PostgreSQL was left running. Isolated API `3012` and web `3010` were stopped after the browser check. That stop is not an application failure.

## Tests

- `siteVisitPhase6` 9 passed. `siteVisits` routes 7 passed. Reminders, automation, and tracking rules 10 passed. Follow-up helpers and overdue lead route 7 passed. Developer names 7 passed. Target calendar 4 passed.
- Web calendar and dashboard paths 8 passed. Mobile site-visit helpers 2 passed.
- `tsc --noEmit` passed for API, web, and mobile before the final analytics panel. API and web were typechecked again after that panel.
- Biome on the touched files reported no errors. The visit detail effect warning is existing.
- Live API on the phase 6 database: create stayed `scheduled`, confirm set `confirmedByClient` without changing status, a second confirm stayed scheduled, complete stayed completed on the second call, changing that visit back to scheduled returned `409`, and the other executive's update returned `403`.
- Browser at desktop and 390px: admin used awaiting confirmation, project and executive filters, weekend, and the analytics note. The executive saw Schedule and the project filter, and did not see the executive filter. The manager workspace showed awaiting confirmation. No WhatsApp, SMS, email, or push was sent. Scheduler mode was disabled.

Phase 3B, 3C, and 4A PostgreSQL suites were not retargeted. They require their own disposable database names.

## Carried release blockers

- Windows standalone symlink `EPERM`.
- Physical Android validation.
- Phase 7 confirmed-booking attribution is not built. Visit analytics do not invent a booking rate.
- Phase 9 financial formulas are not implemented. Phase 2 D-FIN-01 and D-FIN-03 stay open.
- D-VISIT-02 GPS rules and D-SALE-01 stay unchanged.

## Not done

No production or staging access, no push, no merge, and no Phase 7 work.
