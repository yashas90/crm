# 04 — Product Implementation Decisions

Source: Phase 2 register `16`, backlog `17`, roadmap `18`, questionnaire `19`.  
No proposed rule is treated as approved.

## Blocks the first lead-management batch

The first product batch in the roadmap (after engineering closure) is lead SLA, timeline trust, and duplicate handling — **without** changing assignment algorithms.

| ID | Why it blocks | If unanswered |
|----|----------------|---------------|
| D-LEAD-01 | Status vs pipeline language for any SLA/timeline UI | Ship labels that match `lead_status` only; leave kanban copy unchanged |
| D-LEAD-03 | Merge vs reject-only changes lead identity | Keep phone_key 409 reject; no merge UI |
| D-LEAD-08 | SLA minutes are a new business rule | Do not invent thresholds; document current task/SLA jobs only |
| D-LEAD-04 | Workload-aware allocation is a new allocator | **Out of batch** — keep round-robin (invariant) |
| D-LEAD-07 | Recycle timing | Do not retune age-out jobs |

D1 and D2 are **not** product blockers. Notes path is correct. Status field name is `leadStatus`.

## Does not block the first lead batch

D-CALL-05, D-MKT-*, D-COMM-*, D-SALE-*, D-FIN-*, D-HR-*, D-AI-02, D-ROLE-01, D-AUTH-01, D-PLAT-01 (outbox) — later phases.

D-PLAT-02 (push for Linux standalone CI) blocks **production release confidence**, not a docs-only or contract-test lead fix.

## Confirmed rules to preserve

Phone last-10 identity, round-robin as the allocator, talk-time formula freeze (D-CALL-02), TCF/incentive freeze (D-COMP-01), three roles, single tenant, no marketplace, no outbox table until D-PLAT-01 is approved.

## First batch may start only after management

1. Accepts this consolidated baseline.
2. Answers D-LEAD-01, D-LEAD-03, and D-LEAD-08 **or** explicitly scopes the batch to contract/docs only (no SLA numbers, no merge, no allocator change).
