# Phase 7 implementation report

**Classification:** PHASE 7 — MINIMAL SCHEMA OR BUSINESS APPROVAL REQUIRED

**Branch:** `phase-7-bookings-sales`  
**Baseline:** `26ce17e0eb5d0c6b9700d41c19218061a89f1eae`  
**Implementation commit:** `22e6c7c992c8f56724b09741669303d30d69ec71`  
**Schema change executed:** none. Migrations `0000` through `0076` were not edited.

## Reused

Unit reserve, book, and release stay on `project_units`. Booking PDFs, `booking_documents`, and the existing PDF route stay in place. Booking a unit still follows the existing lead-won update. Transaction closures, TCF shares, and incentive formulas were not changed. Monthly booking achievement still comes from the Phase 4A resolver and stays `unavailable`. The optional preset of 4 confirmed bookings is not assigned.

## What is blocked

No current column is an immutable booking-time sales owner. `booking_documents.agent_id` is the PDF preparer. `unit_booked` stores the actor. `leads.assigned_to` can change later. Closure shares are financial attribution. Counting any of those would invent achievement.

The proposed table is `docs/crm-development/phase-7/0077_sales_bookings.sql`. SHA-256 `5227e19c48e87bd3b3284b65779f510a3053bd7db60eb5f4044c448e27777d19`. It is not journaled and was not applied. `propninja_phase7_test` has no `sales_bookings` table. Details and the Drizzle shape are in `phase-7/EXACT_BOOKING_SCHEMA_APPROVAL.md`.

The counting rules are implemented and tested in `apps/api/src/lib/bookingAttribution.ts`, and they are not connected to the live resolver:

- The sales owner is the lead assignee at the booking commit. The creator is stored separately.
- A missing assignee is `unavailable` and is not given to another employee.
- Lead reassignment does not change the snapshot.
- Cancelled rows stay stored and are removed from confirmed counts, including the booking month. Sale value on those rows is not treated as revenue.
- A repeated submission key is rejected.
- A won lead with no booking row does not count.

## Decisions required before execution

1. Confirm the booking-time sales owner is the lead's `assigned_to` at the authorized commit. D-SALE-01 remains visit-credit evidence and is not used. If the owner must be the visit-credit agent, say so. Do not apply `0077` until this is confirmed.
2. Confirm a later cancellation removes that booking from confirmed achievement in its original month. The row is kept and no financial record is reversed. If a closed month must stay frozen, say so before applying `0077`.

D-SALE-03, D-SALE-04, D-FIN-01, and D-FIN-03 stay open. No commission policy was added.

## What shipped without the table

Web and mobile booking lists say these rows are booking PDFs and that sales-owner achievement is unavailable. The web column is "PDF prepared by". Existing project, date, and search filters remain. Executives still see only their PDF or current-lead scope from the existing booking list. That scope is not sales attribution.

## Database

Isolated cluster `127.0.0.1:5434`. Database `propninja_phase7_test`, owner `propninja_test_runner`, `rolsuper` false. Migrations through `0076` applied. Synthetic seed loaded. Earlier phase databases were not modified.

## Tests

- Booking attribution 4 passed. Booking PDF routes 4 passed. Booking PDF helpers 2 passed.
- Phase 7 identity test passed: runner, `propninja_phase7_test`, port `5434`, `sales_bookings` absent.
- API, web, and mobile `tsc --noEmit` passed.
- Browser at desktop and 390px: admin, manager, and executive opened Bookings and saw that the PDF preparer is not the sales owner. Isolated API `3012` and web `3010` were stopped afterward. PostgreSQL on `5434` was left running.

## Carried release blockers

- Windows standalone symlink `EPERM`.
- Physical Android validation.
- Phase 9 financial formulas are not implemented.

## Not done

No production or staging access, no push, no merge, and no Phase 8 or Phase 9 work.
