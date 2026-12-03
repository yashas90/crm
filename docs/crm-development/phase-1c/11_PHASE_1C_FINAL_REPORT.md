# 11 — Phase 1C Final Report

## Acceptance status

**ACCEPTANCE CANDIDATE WITH DOCUMENTED INFRASTRUCTURE BLOCKERS**

Mandatory lint passed again. The disposable migration catalog and the scheduler lock domain were re-checked. HTTP results in items 12–16 come from an earlier pass on this branch; the API was not running in the final pass. Full acceptance stays blocked until the Linux CI standalone build is observed and broader UI coverage runs.

## Section 26 answers

1. Start: `phase-1b-security-and-reliability` @ `280619d`
2. Final branch: `phase-1c-staging-and-runtime-verification`. Lock-domain commit: `9843ca3`. Documentation for that commit is the tip after this report.
3. Lint: **PASS** (`pnpm lint` exit 0)
4. Standalone build: **FAIL locally (EPERM)**; CI workflow prepared
5. Mobile: unit/isolation **PASS**; emulator export **unverified locally**
6. Isolated staging: disposable DB + API `:3011` **YES**; Docker compose **documented**, Docker **not installed**
7. Migrations: **73/73** on `propninja_phase1c_test`; **92** tables; repeat migrate exit 0 and the journal stayed 73
8. Tests: safety 21; API focused 42; lint packages 7 — see report 09
9. Runtime-verified features: auth, locations/calling gates, leads create/dedupe, projects, site-visits list, reports/calls, users
10. Runtime-unverified: full web UI, mobile native, Meta/WA live paths (mocked only historically)
11. Broken/partial: lead notes 404 path; status field observation
12. Authz: unauth 401; agent/manager locations 403; admin 200 — **pass**
13. Leads: create + duplicate 409 — **pass**
14. Calling: overview + calls report — **pass** (no live telephony)
15. Site visits/sales: list OK; booking deep flows not fully exercised
16. Tracking/reporting: locations admin OK; GPS collection not exercised
17. Scheduler modes: unit **7/7 pass**. API was not restarted in the final pass
18. Redis/PG fallback: **fixed and tested**. Dedicated transaction lock is nested under Redis. Two sessions on `propninja_phase1c_test` cannot hold the same job id. Exactly-once is not claimed
19. Outbox: **deferred** — decision doc 06
20. Defect backlog: doc 08
21. Blockers: CI run, Docker/WSL optional, outbox approval, UI E2E
22. Commits: recorded in PROGRESS
23. Git: local only
24. Product planning: **ready with caveats**
25. Production deploy: **not ready**
