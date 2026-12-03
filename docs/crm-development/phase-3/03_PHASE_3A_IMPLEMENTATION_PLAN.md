# Phase 3A implementation plan

The earlier file `00_BATCH_3A_IMPLEMENTATION_PLAN.md` is the planning record from before this build. This file is the plan that was executed.

1. Keep `GET /api/leads` pagination, search, filters, sort, and scope counts.
2. Keep server-side filtering. Do not load the full table into the browser.
3. Keep `leadStatus` on list and detail.
4. Keep notes on `POST /api/leads/:id/notes`.
5. On duplicate create or phone update, return 409 with the existing message.
6. Add `details.existingLeadId` only after `canViewLead` succeeds.
7. Web and mobile offer a way to open that lead. They do not show another owner's name.
8. Do not change round-robin, SLA math, status transitions, or schema.

Out of scope: 3B enforcement, 3C timer, global theme replacement, new customer master.
