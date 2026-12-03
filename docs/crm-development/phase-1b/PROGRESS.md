# Phase 1B Progress Tracker

**Branch:** `phase-1b-security-and-reliability`  
**Base:** `218b69d` (Phase 1A accepted HEAD)  
**Started:** 2026-12-03

| Task ID | Status | Evidence | Root cause | Proposed fix | Changed files | Tests | Verification | Blockers | Commit SHA |
|---------|--------|----------|------------|--------------|---------------|-------|--------------|----------|------------|
| P1B-00 Branch + tracker | DONE | git branch from 218b69d | — | — | phase-1b/* | — | HEAD on 1B branch | — | |
| P1B-01 Authz audit | DONE | 02/03 docs | Web prefixes omitted | Add prefixes | dashboard-paths | path tests | Pass | — | |
| P1B-02 Authz fix + tests | DONE | middleware + tests | Shell leak | Session gate | web middleware, API tests | 25+ | Pass | — | |
| P1B-03 Scheduler inventory | DONE | 06 doc | Dual start | Inventory | docs | — | — | — | |
| P1B-04 Scheduler ownership | DONE | schedulerMode + startBackgroundJobs | Overlap when BullMQ | Mode plan | api jobs/lib | schedulerMode.test | Pass | — | |
| P1B-05 Idempotency/locks | DONE | jobExecutionLock | Multi-replica | Redis/PG locks | jobs + lock lib | lock.test | Pass | durable outbox deferred | |
| P1B-06 Integration security | DONE | portal log | Token in logs | Fingerprint | integrationsPortal | existing portal tests | — | unsigned local-dev deferred | |
| P1B-07 Privacy/logging | DONE | logger sanitize | Sensitive meta | Redact keys | logger.ts | logger.test | Pass | — | |
| P1B-08 Env override | DONE | apiBaseUrl | Tests could opt-in | Block in Jest | mobile apiBaseUrl | apiBaseUrl tests | Pass | interactive override remains | |
| P1B-09 CRLF lint | PARTIAL | .gitattributes | Working-tree CRLF | LF policy | .gitattributes/.editorconfig | `pnpm lint` | FAIL | renormalize | |
| P1B-10 Windows/CI build | BLOCKED | EPERM symlink | Win no symlink | CI Linux verify | docs | next build | FAIL local | CI push not authorized | |
| P1B-11 Docs + commits | DONE | phase-1b/* | — | Evidence pack | docs + hubs | — | — | mgmt approval | `967503e` |

## Acceptance

**ACCEPTANCE CANDIDATE WITH DOCUMENTED ENGINEERING BLOCKERS** — see `20_PHASE_1B_FINAL_REPORT.md`.

**Implementation commit:** `967503e` — `security(crm): harden authz, scheduler ownership, and sensitive handling`
