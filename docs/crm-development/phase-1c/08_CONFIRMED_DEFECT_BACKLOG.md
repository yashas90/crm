# 08 — Confirmed Defect Backlog

| ID | Sev | Defect | Evidence | Action |
|----|-----|--------|----------|--------|
| D1 | P2 | Lead notes/activities POST paths 404 on runtime smoke | AUTH matrix LEAD-R4 | Map correct endpoint or fix routing — product/engineering follow-up |
| D2 | P2 | Lead GET response `status` empty in smoke client | LEAD-R3 | Confirm response DTO; may be client path (`data.lead.status`) |
| D3 | P1 eng | Windows Next standalone symlink EPERM | local build | Verify via Linux CI workflow |
| D4 | P2 | Durable outbox absent for WA/email/push | Analysis | Awaiting schema approval |
| D5 | P3 | Local PG 18 vs documented PG 16 | migrate OK | Prefer PG 16 in Docker/CI |
| D6 | P1 eng | Pooled advisory locks and Redis/Postgres were separate lock domains | Code review + disposable two-session test | **Fixed** in Phase 1C: dedicated transaction lock nested under Redis |

No P0 security regressions found in runtime smoke. Phase 1B authz fixes held.
