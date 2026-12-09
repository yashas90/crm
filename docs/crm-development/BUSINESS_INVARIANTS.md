# Business Invariants

These behaviours must not change without an approved product phase. Detail and evidence: `docs/crm-audit/06_BUSINESS_RULES.md`.

1. **Lead phone identity** — dedupe / link via last-10 digits (`phone_key`); primary-phone listing flags matter for list queries.
2. **Assignment** — round-robin and assignment rules own distribution; do not invent parallel allocators.
3. **Calling reports** — count lead-related talk only (CRM + calling-data + lead-matched device); answered threshold uses `MIN_TALK_SECONDS` (default 3).
4. **Lead status / pipeline** — status check constraints and pipeline stage semantics stay aligned with schema checks.
5. **Site visits** — public token flows and GPS check-in rules remain API-owned.
6. **TCF / incentives / appraisals** — formula and approval gates stay in API services. `D-P9-FIN-01` through `D-P9-FIN-19`, `D-P9-APP-01` through `D-P9-APP-11`, `D-FIN-01`, and `D-FIN-03` are approved in `product-roadmap/APPROVED_BUSINESS_DECISIONS.md`. Missing history stays unpaid. Do not overwrite stored results, change payroll, or treat property sale value as company revenue.
7. **Tracking hours / retention** — driven by tracking settings/env; purge jobs enforce retention.
8. **Roles** — only `admin` | `manager` | `agent` at DB check level.
9. **Single tenant** — all operational data scoped to the configured org constant.
10. **Integrations** — Meta/WA/SMS/email side effects are real-world actions; never fire casually from tooling.

When fixing bugs, prefer restoring the invariant — not redefining it.
