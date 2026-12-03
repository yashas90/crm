# Feature Registry (pointer)

**Canonical feature IDs and statuses:** [`docs/crm-audit/29_FEATURE_REGISTRY.md`](../crm-audit/29_FEATURE_REGISTRY.md)

Do not fork a second full matrix here. When implementing a phase:

1. Reference the feature ID (e.g. `CALL-004`, `AUTH-002`).
2. Update status notes in the audit registry **or** append a phase note below.

## Phase 1A notes

| ID | Note |
|----|------|
| PLAT-005 | Isolated unit tests exercised as part of baseline |
| PLAT-006 | API/Web TypeScript `--noEmit` kept green |
| PLAT-007 | Mobile TypeScript `--noEmit` fixed in 1A |
| PLAT-008 | `@propninja/db` Biome CRLF lint fixed in 1A |
| AUTH-002 | Confirmed HttpOnly; no auth redesign in 1A |
