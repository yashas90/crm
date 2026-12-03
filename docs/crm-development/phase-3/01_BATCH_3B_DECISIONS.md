# Batch 3B — Plans only

None of these capabilities are implemented. Each one needs a management answer or a schema approval that does not exist.

Source: `phase-2/16_BUSINESS_DECISION_REGISTER.md`. Status remains `REQUIRES MANAGEMENT INPUT` unless noted.

## D-LEAD-01 — Status vs pipeline stage

`lead_status` is the checked enum and the field reports use. `pipeline_stage` is a separate nullable column. 3A will label `leadStatus` only.

3B options stay A keep both, B stage-only, C status-only. Recommended earlier: A plus clearer labels. **Not approved.** No 3B work until chosen.

## D-LEAD-03 — Duplicates beyond reject

Today: create with the same `phone_key` returns 409. There is no merge.

3B “customer-level duplicate management” is option B (suggest merge) or C (auto-merge). **Not approved.** 3A only explains the 409. No customer table and no merge API.

## D-LEAD-08 — First-contact SLA

Tasks and SLA jobs exist. No approved minute target by source. The register’s “hot leads under 15 minutes” is a recommendation, not a rule.

3B first-contact SLA and manager escalation **wait on D-LEAD-08**. Escalation without a threshold would invent policy.

## D-LEAD-07 — Lead recycling

NA / age-out jobs exist (LEAD-015). Recycle days and owners are not confirmed.

3B recycling **waits on D-LEAD-07**. Do not retune those jobs in Phase 3.

## D-LEAD-04 — Workload allocation

Round-robin and assignment rules remain the only allocator (business invariant).

Workload-based allocation is option B. **Not approved.** It is excluded from 3A and 3B implementation.

## D-LEAD-05 — Rule-based scoring

LEAD-009 already scores leads. Weight changes are a business rule. **Not approved.** 3B may later expose the existing score. It will not retune weights in this phase.

## Multiple project enquiries

A lead has one `project_id`. A history of several enquiries is a new relationship. That needs a schema proposal (reuse, backfill, rollback, tests) and explicit approval. **Not proposed as a migration now. Not implemented.**

## Mandatory follow-up policies

Requiring a follow-up on status change is a new rule. It is not in the confirmed decision list. **Not implemented.**

## Summary

| Capability | Decision | This phase |
|------------|----------|------------|
| First-contact SLA | D-LEAD-08 | Plan only |
| Manager escalation | Depends on D-LEAD-08 | Plan only |
| Lead recycling | D-LEAD-07 | Plan only |
| Customer-level duplicates | D-LEAD-03 | Plan only |
| Multiple project enquiries | Schema not approved | Plan only |
| Mandatory follow-up | No decision id approved | Plan only |
| Scoring weight changes | D-LEAD-05 | Plan only |
| Workload allocation | D-LEAD-04 | Plan only; round-robin stays |
