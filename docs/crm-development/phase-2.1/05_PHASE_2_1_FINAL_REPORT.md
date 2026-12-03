# 05 — Phase 2.1 Final Report

## Status

**CONSOLIDATED BASELINE READY — AWAITING APPROVAL OF THE FIRST PRODUCT BATCH**

No HRMS, Exotel, AI, finance, automation, UI redesign, marketplace link, push, or production deploy.

## Section 10 answers

1. Start: `phase-2-product-architecture` @ `4b6e040` (Phase 1C base `8e9c5ea`).
2. Missing from planning: `9843ca3`, `e71ed77`.
3. Reconciled: dedicated Postgres advisory lock nested with Redis; lock tests; Phase 1C evidence docs; drizzle-kit fail-closed URL.
4. Final: `phase-2.1-consolidated-baseline` @ `445f5d6` (merge `d7c5c11` of `4b6e040` + `e71ed77`; notes contract `3cb5d15`).
5. Scheduler: unit locks **5** pass, mode **7** pass, advisory key **1** pass. Split-brain path covered. Outbox not implemented.
6. Lint: **exit 0** (`pnpm lint`, 7 tasks).
7. TypeScript: API, web, mobile, db, types — all **exit 0**.
8. DB safety: **21** pass.
9. Lead notes: product `POST /api/leads/:id/notes` is valid; Phase 1C 404 was the wrong path. Contract test **3** pass.
10. Lead status: authoritative column `lead_status` exposed as `leadStatus`. `pipeline_stage` is separate and unused by report SQL. Smoke `status` was a client field-name mismatch.
11. CI blockers: workflow not run; Linux standalone still unverified; push not authorized. `ci.yml` does not deploy but will run on push.
12. First product batch prerequisites: management accepts baseline and answers D-LEAD-01 / D-LEAD-03 / D-LEAD-08, or scopes the batch to no new rules.
13. Remaining decisions: full register in `phase-2/16_BUSINESS_DECISION_REGISTER.md` — none marked APPROVED.
14. Git: local consolidated branch; previous branches kept.
