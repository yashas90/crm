# 10 — Authentication and Permissions

## Authentication

| Mechanism | Implementation | Status |
|-----------|----------------|--------|
| Login | bcrypt password + JWT (`jose`) | VERIFIED code |
| Refresh | `/api/auth/refresh` + refresh sessions table | VERIFIED |
| Logout / revoke | token blocklist + session revoke | VERIFIED |
| Password reset | token table + email | VERIFIED |
| Web gate | `propninja_session` cookie middleware | VERIFIED |
| Mobile | Bearer JWT + SecureStore | VERIFIED |
| Demo auth | `ALLOW_DEMO_AUTH` **not** used in login path | VERIFIED disabled |
| 2FA | Not found | NOT IMPLEMENTED |

## Roles

| Role | Meaning |
|------|---------|
| admin | Full bypass via `roleHasPermission` |
| manager | Team/org operations; reports view_reportees; often org-wide in practice |
| agent | Own leads, dialing, calling data, limited reports |

Source: `packages/types/src/permissions.ts`, `apps/api/src/lib/permissions.ts`, `apps/api/src/middleware/auth.ts`.

## Permission catalog

Large string catalog (leads, users, reports, projects, tasks, ACL, invoice, media, …). Admin always true. Manager/agent allow-lists.

**ASSUMED:** Some catalog permissions unused by API routes (invoice/listing integration strings).

## Object-level auth

- Leads: `canViewLead` / `canEditLead` by assignee + role
- Reports: agents forced to self; managers org-wide helper
- Dial-pad lookup returns any org lead for linking (privacy tradeoff for call tracking) — VERIFIED recent change

## Session security

- JWT secret min length enforced in env
- Refresh rotation / cleanup jobs
- Login brute-force limiter
- IP blocklist with heal for authenticated users
