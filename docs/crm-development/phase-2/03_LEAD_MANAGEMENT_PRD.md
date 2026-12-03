# 03 — Lead Management PRD

## Business problem

Channel partners live or die by speed-to-lead, fair allocation, duplicate control, and disciplined follow-up. PropNinja already implements a substantial lead stack; CRM 2.0 should deepen quality and SLA, not replace it.

## Current implementation (evidence)

| Capability | Status | Notes |
|------------|--------|-------|
| Manual create, list, filter, search, detail, update | IMPL | LEAD-001–003; create+list **RV** Phase 1C |
| CSV import / export | IMPL | LEAD-004/005 |
| Duplicate phone detection | IMPL | LEAD-006 **RV** (409) |
| Assignment, bulk, reshuffle, round-robin rules | IMPL | LEAD-007/008; **invariant** |
| Soft delete / purge / NA age-out | IMPL | LEAD-010/015 |
| Meta / Google / portal ingest | IMPL | LEAD-011–013 |
| Scoring job | IMPL | LEAD-009 |
| Contact pool (calling-data adjacency) | IMPL | CALL-005 |
| Notes | IMPL path `POST /api/leads/:id/notes` → `leadActivities` | Phase 1C smoke **404** on alternate path (D1) — **INVESTIGATE**, do not "fix" in Phase 2 |
| Status on GET | IMPL likely | D2 — client shape / field name; **INVESTIGATE** |

Web: leads, pipeline, tasks, SLA, settings (assignment, scoring, stages).  
Mobile: Leads, LeadCreate, LeadDetail, MyLeads, Pipeline, Tasks.

## Gaps / complexity

- Status vs pipeline stage dual model confuses UX (SALE-001 + lead status).
- No first-class merge UI for duplicates beyond reject-on-create.
- Limited customer-journey timeline productization (activities exist).
- Allocation is rule-based, not workload/intent aware (by design today).
- Lead notes smoke defect may be test-path error — product web already posts notes.

## Proposed improvements (not approved)

1. Intelligent allocation options **behind flags**, default keep round-robin.
2. Qualification checklist (budget, location, config, timeline) with required fields by stage.
3. Intent scoring with human-readable factors (extend LEAD-009).
4. Follow-up prioritization queue (overdue + SLA).
5. Duplicate prevention: soft-match suggestions before create; merge workflow.
6. Lead response SLA + escalation to manager (reuse tasks/SLA).
7. Recycling / reactivation policies for lost/NA (extend LEAD-015).
8. Workload balancing signals (open leads, calls today) — **requires D-LEAD-04**.
9. Unified activity timeline (notes, calls, WA, visits, tasks).

## Out of scope this PRD

Changing assignment algorithms, status transition rules, or phone_key semantics without decision approval.

## Acceptance criteria (when implemented later)

- Existing LEAD-001–015 regression green.
- New allocation modes off by default.
- Notes path documented and covered by contract test.
- Feature registry statuses updated with runtime evidence.
