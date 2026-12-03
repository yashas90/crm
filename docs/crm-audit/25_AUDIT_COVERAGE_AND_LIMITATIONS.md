# 25 — Audit Coverage and Limitations

## Covered

- Monorepo structure, stack versions, deploy topology
- API mount inventory and middleware stack
- DB table catalog (93) and migration count (73)
- Web route inventory (~68) and mobile screen inventory (~34)
- Permissions/roles model
- Integration surface from env + services
- Security non-destructive review
- Feature status classifications from code depth
- Diagrams for architecture, auth, ER, lead lifecycle, integrations, deploy

## Not covered / limited

| Area | Limitation |
|------|------------|
| Production DB content | No Phase 0 writes; no fresh aggregate sampling authorized this session |
| Live integrations | No webhook/call/WA/email triggers |
| Full test/build gate | Not executed this session |
| Every endpoint request/response schema | Not OpenAPI-exported; inventory by registration |
| Pixel-perfect UX / a11y | Not measured |
| Dependency CVE scan | Not run |
| Line-by-line every service | Sampled by domain; deep paths prioritized |
| Runtime VERIFIED WORKING labels | Intentionally rare |

## Assumptions called out

Throughout docs as **ASSUMED**. Treat as hypotheses until proven.

## Resume instructions

Update `AUDIT_PROGRESS.md` before continuing. Prefer reading `24_CRM_SYSTEM_KNOWLEDGE_BASE.md` first.
