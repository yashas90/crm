# 09 — Booking and Sales PRD

## Current

- Pipeline kanban SALE-001.
- Unit reserve/book/sold on `project_units` SALE-002; booking documents SALE-003.
- TCF / incentives / appraisals / approvals / leaderboard SALE-004–008 — **formulas frozen**.
- Builder payout automation SALE-009 **MISSING**.
- No separate `bookings` table — booking is unit status + documents + TCF linkage. **INVESTIGATE** whether a first-class booking entity is needed (D-SALE-03).

## Proposed

Complete booking lifecycle UI, document pack, approval workflow (extend SALE-007), CP sales credit, clash management, first-visit evidence, builder confirmation, sales value tracking, revenue eligibility, cancellation adjustments, performance dashboards.

## Do not invent

Commission or incentive formulas — capture decisions D-COMP-01 / D-FIN-01 only.

## Strategy

IMPROVE unit-centric booking; KEEP TCF/incentive engines; NEW builder payout & clash rules after decisions.
