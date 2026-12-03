# 09 — API Inventory

**Evidence:** `apps/api/src/index.ts` mounts + route files. REST only. No GraphQL.

## Base URL (production)

`https://crm-production-e81d.up.railway.app` (DEPLOY.md; may change)

## Middleware order (authenticated `/api/*`)

IP blocklist → CSRF → mobile app version → JWT auth → heal IP → security monitoring → response cache → user rate limit → routes

## Mount prefixes

| Prefix | Auth | Module |
|--------|------|--------|
| `/health` | Public | Health |
| `/api/public/site-visits` | Public token | Site visits |
| `/api/integrations/meta` | Webhook verify/signature | Meta |
| `/api/integrations/portal` | Portal token | Portal leads |
| `/api/integrations/whatsapp` + `/webhook/whatsapp` | WA verify | WhatsApp |
| `/api/documents/:id/view` | Pre-auth signed/view | Documents |
| `/api/auth` | Mixed | Auth |
| `/api/leads` | JWT | Leads |
| `/api/locations` | JWT | Tracking |
| `/api/calls` | JWT | Calls |
| `/api/dashboard` | JWT | Dashboard |
| `/api/reports` (+ funnel) | JWT | Reports |
| `/api/users` | JWT | Users |
| `/api/projects` (+ units, compare) | JWT | Projects |
| `/api/bookings` | JWT | Bookings |
| `/api/meta` | JWT | Meta admin |
| `/api/integrations` | JWT | Integration status |
| `/api/site-visits` | JWT | Site visits |
| `/api/documents` | JWT | Documents |
| `/api/whatsapp` (+ blaster) | JWT | WhatsApp |
| `/api/sms` `/api/email` `/api/message-templates` | JWT | Comms |
| `/api/admin` (+ contact pool) | JWT admin | Admin |
| `/api/agent` | JWT | Calling data agent |
| `/api/transaction-closures` `/api/tcf` | JWT | Closures |
| `/api/incentives` `/api/appraisals` `/api/approvals` | JWT | Comp |
| `/api/leaderboard` | JWT | Leaderboard |
| `/api/tasks` `/api/sla` `/api/notifications` `/api/audit-logs` | JWT | Ops |
| `/api/assignment-rules` `/api/agent-targets` `/api/pipeline-stages` | JWT | Settings |
| `/api/google-calendar` | JWT (+ OAuth callback public) | Calendar |
| `/api/analytics` `/api/org` `/api/security` `/api/user-roles` | JWT | Misc |

## Scale

- **~200+** distinct method+path registrations (VERIFIED via route file audit)
- Validation: Zod on many routes; not uniformly guaranteed on all (**ASSUMED** gaps)
- Rate limits: IP + per-user + route-specific (calls log, leads write, Meta webhook, uploads)
- Pagination: present on list endpoints via shared helpers (**VERIFIED** patterns; not every list audited)

## Notable public / sensitive surfaces

| Endpoint class | Risk note |
|----------------|-----------|
| Meta/WA webhooks | Signature/token verification required in prod |
| Portal `:token` | Token secrecy critical |
| Document view | Pre-auth — relies on unguessable id/signed access |
| Public site-visit token | Anyone with token can act |

## Consumers

Web React Query hooks, mobile apiClient, Meta/WA/portal external systems, Google OAuth callbacks.

## Detailed method tables

Full method/path tables were enumerated during audit inspection of each route file under `apps/api/src/routes/` (see Phase 0 discovery notes in `AUDIT_PROGRESS.md` Batch B). Re-generate programmatically before OpenAPI publication.
