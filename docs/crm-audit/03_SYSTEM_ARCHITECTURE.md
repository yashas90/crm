# 03 — System Architecture

**Source:** code + DEPLOY.md. Diagrams = actual implementation, not future ideal.

## High-level

PropNinja CRM is a **single-tenant** real-estate channel-partner CRM:

1. **Web back-office** (Next.js) for admins/managers/agents
2. **Mobile field app** (Expo) for dialing, GPS tracking, site visits, calling data
3. **Hono API** as the only business backend
4. **PostgreSQL** as system of record
5. **Redis** optional (rate limits, BullMQ); in-process job fallbacks when absent
6. **R2** for documents; **Expo push** + in-app notifications; **Meta / WhatsApp / Twilio / Resend / Google Ads / Google Calendar** integrations

## Request path (authenticated)

Browser/App → HTTPS → API (`/api/*`) → IP blocklist → CSRF (cookie-only) → mobile version gate → JWT auth → rate limit → route → service → Drizzle → Postgres

Public exceptions (pre-auth): Meta/WhatsApp/portal webhooks, public site-visit token APIs, document view URL, `/health`.

## Auth model

- Roles: `admin` | `manager` | `agent`
- JWT in Authorization Bearer (mobile) or cookie + localStorage session flag (web middleware)
- Permission catalog in `@propninja/types/permissions`; admin bypasses all
- Object-level lead access: agents own assigned leads; managers treated org-wide for many reports

## Jobs

- Boot: Meta continuity, Google Ads sync, follow-up notifications, report emails
- BullMQ repeatables when Redis present (scoring, SLA, purges, Meta CAPI, tracking health, …)
- Dual-path risk: some jobs also run in-process even with Redis (**VERIFIED** in `startBackgroundJobs`)

## Diagrams

See `diagrams/`:

1. `01_system_architecture.mmd`
2. `02_service_relationships.mmd`
3. `03_auth_flow.mmd`
4. `04_database_er.mmd`
5. `05_lead_lifecycle.mmd`
6. `06_integrations.mmd`
7. `07_deployment.mmd`
