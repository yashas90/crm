# 21 — Risk Register

| ID | Risk | Severity | Likelihood | Evidence | Mitigation direction |
|----|------|----------|------------|----------|----------------------|
| R1 | Call talk-time undercount / OEM variance | High | High | Historical Hemashree gap; device vs CRM | Keep lead-matched device merge; APK native fix |
| R2 | Dual background schedulers double-send | High | Medium | startBackgroundJobs | Single runner |
| R3 | Accidental prod wipe via scripts | Critical | Low | wipe-production-db.ts | Remove from default paths; confirm |
| R4 | XSS → cookie session abuse (JWT already HttpOnly) | Medium | Medium | Phase 0.1 auth.ts | CSP + CSRF; original JWT-theft path mitigated |
| R5 | Meta/WA outage or token expiry | High | Medium | Integration-heavy lead intake | Alerts + refresh jobs |
| R6 | GPS privacy/compliance | High | Medium | Always-on tracking | Retention, consent, access logs |
| R7 | Report performance at scale | Medium | Medium | In-memory aggregates | SQL pushdown / limits |
| R8 | Single-tenant constant future lock-in | Medium | High | SINGLE_TENANT_ORG_ID | Explicit product decision |
| R9 | Middleware auth gap web routes | Medium | Medium | middleware prefixes | Fix allowlist |
| R10 | Docs/env drift (demo auth, min version) | Medium | High | CLAUDE vs code | Doc sync |
| R11 | Lead assignment race under concurrency | Medium | Medium | RR state table | Transactional claim |
| R12 | No staging | Medium | High | Deploy docs | Add staging |
