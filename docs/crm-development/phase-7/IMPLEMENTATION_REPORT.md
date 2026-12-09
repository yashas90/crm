# Phase 7 implementation report

**Classification:** PHASE 7 — ACCEPTED FOR LOCAL MVP INTEGRATION

**Branch:** `phase-7-bookings-sales`  
**Baseline:** `32fc0a99d05f7a1781c3e2f00c0baac60d2613d7`  
**Database:** `propninja_phase7_test` on `127.0.0.1:5434`, role `propninja_test_runner`, not superuser.

## Migration

Approved file `docs/crm-development/phase-7/0077_sales_bookings.sql` was copied unchanged into `packages/db/migrations/0077_sales_bookings.sql`.

SHA-256 `26b13b9546ad0f239fb118ddacaec85576a4d6c9c62d7910345229f8bbabd4bd`.

Journal entry idx 77, tag `0077_sales_bookings`, `when` `1780632546765`. Drizzle tracking on the isolated database stores that same hash and timestamp. Migrations `0000` through `0076` were not edited. The cancellation check is in the exported Drizzle table. Triggers stay in SQL.

Empty rollback, nonempty rollback refusal, and later-migration refusal were run on disposable `propninja_phase7_rollback_test`, then that database was dropped. The applied Phase 7 database was not rolled back.

## Booking API

`/api/sales-bookings` creates, lists, reads, marks sold, and cancels. `/api/bookings` remains the PDF list. The owner is the locked lead assignee. The creator is the signed-in user. Unassigned leads are rejected on a new booking. An authorized retry returns the original row after the lead is reassigned or unassigned. A different payload for the same submission key is a conflict. A caller who cannot read the original row gets no booking body.

## Legacy units

A unit booking locks the lead, then the project, then the unit, and writes the sales row in the same transaction. An unassigned lead rolls the unit status back. The unit submission key includes a generation number, so cancellation does not block the next booking of that unit. Confirmed achievement counts `sales_bookings` only.

## Targets and money

Booked and sold rows count for the immutable owner in the original booking month. Cancellation removes that month's count. Months before the first attributable booking stay unavailable. The preset of 4 is not assigned. Property sale value is summed as text. Recognized revenue, TCF, incentives, closures, appraisal, and ESOP were not changed.

## Clients

Web `/bookings` and the mobile bookings screen create and list sales bookings, with my, team, and all scopes, cancellation, and the monthly summary. Inventory PDFs stay available and are not the achievement source.

## Release blockers

Physical Android acceptance was not run. The Windows standalone symlink EPERM check was not run. No production or staging access, push, merge, or deployment.
