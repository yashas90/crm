# 24 — CRM System Knowledge Base

Central reference for future engineers and AI agents. Prefer this + numbered audit files over rediscovering the monorepo.

## What PropNinja CRM is

Single-tenant real-estate **channel partner CRM** for lead ops, field calling, site visits, projects/units, WhatsApp blasting, Meta lead ads, tracking, and sales incentives/TCF — **not** a full HRMS and **not** connected to a property marketplace in this repo.

## Repo map (one glance)

- `apps/api` — Hono REST + jobs (source of truth for business rules)
- `apps/web` — Next.js 15 admin/agent back-office
- `apps/mobile` — Expo 53 Android field app
- `packages/db` — Drizzle + 73 migrations + seed
- `packages/types` — permissions, enums, call-metrics
- `packages/ui` — small shadcn subset
- Deploy: Railway (API/DB/Redis), Vercel (web), EAS (mobile)

## Commands

```bash
pnpm dev
pnpm --filter @propninja/api test -- <pattern>
pnpm db:migrate
pnpm check   # biome
```

Use **pnpm only**.

## Auth / roles

Roles: `admin` | `manager` | `agent`. JWT via `jose`. Web: HttpOnly JWT cookie + `propninja_session` middleware marker (profile only in localStorage). Mobile Bearer + SecureStore. Permission catalog in `@propninja/types/permissions`; admin bypasses.

## Data model essentials

- `leads.phone_key` last-10 digits; soft-delete `deleted_at`
- `call_records` CRM logs; `contact_call_logs` calling-data; `agent_call_logs` device OS log
- Calling **reports** combine lead-linked CRM + calling-data + **lead-matched** device rows; exclude personal/non-lead dialer
- Answered = measurable talk (`MIN_TALK_SECONDS`, default 3)
- Org: `SINGLE_TENANT_ORG_ID` constant despite `org_id` columns

## Lead journey

Ingest (manual/CSV/Meta/Google/portal/WA/calling) → dedupe → assign → status progression → site visit → booking/TCF → incentives. Jobs age-out, purge, score, notify.

## Mobile calling truth

1. Dial from lead/calling-data/dialpad  
2. Native CallLog duration (talk only)  
3. `POST /api/calls/log`  
4. Reports may still merge device logs if auto-log wrote 0  

## Integrations

Meta, WhatsApp Cloud, Twilio SMS, Resend, R2, Expo push, Google Ads poll, Google Calendar, portal webhooks. No Exotel/WATI/eSSL.

## Jobs caveat

BullMQ when Redis present **and** some in-process timers always — risk of double execution.

## Where to look

| Need | Path |
|------|------|
| Routes | `apps/api/src/index.ts` + `routes/` |
| Call report | `loadCombinedCallEvents.ts`, `combinedCallStats.ts`, `reportService.ts` |
| Permissions | `packages/types/src/permissions.ts`, `apps/api/src/lib/permissions.ts` |
| Schema | `packages/db/src/schema/index.ts` |
| Deploy | `DEPLOY.md`, `railway.toml` |
| Audit detail | `docs/crm-audit/00`–`26` |

## Do not

- Run wipe/seed against production
- Assume demo auth login works
- Assume a file implies a finished feature — trace UI→API→DB
- Connect marketplace or trigger live WA/calls without approval

## Audit limitation

Most features are **IMPLEMENTED – RUNTIME UNVERIFIED** in Phase 0. Re-verify with staging before claiming VERIFIED WORKING.
