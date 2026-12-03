# 07 — Database Audit

**Evidence:** `packages/db/src/schema/index.ts`, migrations journal, `constants.ts`, `seed.ts`.  
**No production DB mutation performed in this audit.**

## Summary

| Metric | Value | Label |
|--------|------:|-------|
| Tables | 92 | VERIFIED (Phase 0.1 recount of `pgTable(`) |
| Migrations | 73 | VERIFIED |
| Drizzle pgEnums | 0 (CHECK constraints) | VERIFIED |
| Soft-delete tables | 3 (`leads`, `projects`, `agent_calling_data`) | VERIFIED |
| Tenancy | Single-tenant constant `…0000aa` | VERIFIED |

## Integrity observations

| Finding | Severity | Evidence |
|---------|----------|----------|
| Schema multi-tenant, runtime single-tenant | Informational | `org_id` everywhere + constant |
| `portal_webhooks` without `org_id` | Medium | Schema |
| Soft-delete only on few entities | Medium | Orphan risk on hard deletes mitigated by cascades/set null |
| Heavy lead indexes | Positive | phone_key, org composites |
| Seed wipes demo org | High if pointed at prod | `seed.ts` |

## Backup / DR

Documented in `docs/BACKUP_SETUP.md` (pre-existing). **RUNTIME UNVERIFIED** in this phase.

## Transactions

Services use Drizzle queries; some multi-step flows may not wrap all writes in a single transaction (**ASSUMED** — review per critical path before changes).

## ER diagram

See `diagrams/04_database_er.mmd`.
