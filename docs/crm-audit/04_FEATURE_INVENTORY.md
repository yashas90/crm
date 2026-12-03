# 04 — Feature Inventory

Statuses are **code-evidence classifications**, not production runtime proofs unless noted.  
Default for deep UI+API+DB paths: **IMPLEMENTED – RUNTIME UNVERIFIED**.

## A. Lead Management

| Feature | Status | Evidence |
|---------|--------|----------|
| Manual lead create | IMPLEMENTED – RUNTIME UNVERIFIED | `POST /api/leads`, web/mobile create screens |
| Bulk CSV import | IMPLEMENTED – RUNTIME UNVERIFIED | `leadImportService`, import batches, web dialog |
| Meta Ads leads | IMPLEMENTED – RUNTIME UNVERIFIED | webhooks + sync jobs + settings/meta UI |
| Google Ads leads | IMPLEMENTED – RUNTIME UNVERIFIED | poll job when `GOOGLE_ADS_SYNC_ENABLED` |
| Portal website leads | IMPLEMENTED – RUNTIME UNVERIFIED | `/api/integrations/portal/:token` |
| Source tracking | IMPLEMENTED – RUNTIME UNVERIFIED | `lead_source`, reports/sources |
| Duplicate detection | IMPLEMENTED – RUNTIME UNVERIFIED | `phone_key` / `findLeadByPhone` |
| Assignment / bulk / reshuffle | IMPLEMENTED – RUNTIME UNVERIFIED | assign routes, assignment rules, bulk-reshuffle |
| Round-robin rules | IMPLEMENTED – RUNTIME UNVERIFIED | `lead_assignment_rules` + `assignment_rule_state` |
| Lead scoring | IMPLEMENTED – RUNTIME UNVERIFIED | scoring config + job |
| Stages / status | IMPLEMENTED – RUNTIME UNVERIFIED | pipeline stages + lead_status checks |
| Follow-ups / tasks | IMPLEMENTED – RUNTIME UNVERIFIED | `next_followup_at`, tasks module |
| Soft delete / purge | IMPLEMENTED – RUNTIME UNVERIFIED | `deleted_at` + purge jobs |
| Export | IMPLEMENTED – RUNTIME UNVERIFIED | `/api/leads/export` |

## B. Sales / pipeline / visits / bookings / TCF

| Feature | Status | Evidence |
|---------|--------|----------|
| Pipeline kanban | IMPLEMENTED – RUNTIME UNVERIFIED | web + mobile pipeline |
| Site visits + public token | IMPLEMENTED – RUNTIME UNVERIFIED | site-visits + public APIs |
| GPS check-in / zones | IMPLEMENTED – RUNTIME UNVERIFIED | tracking routes + zones table |
| Unit inventory / book / reserve | IMPLEMENTED – RUNTIME UNVERIFIED | project units API |
| Bookings list | IMPLEMENTED – RUNTIME UNVERIFIED | `/bookings` |
| Transaction closures (TCF) | IMPLEMENTED – RUNTIME UNVERIFIED | TCF forms + approvals |
| Incentives / appraisals / leaderboard | IMPLEMENTED – RUNTIME UNVERIFIED | incentives, approvals, leaderboard modules |
| Builder payout automation | NOT IMPLEMENTED | No payout provider integration found |
| Exotel click-to-call | NOT IMPLEMENTED | Native SIM dialer instead |

## C. Projects

| Feature | Status | Evidence |
|---------|--------|----------|
| Project CRUD + wizard | IMPLEMENTED – RUNTIME UNVERIFIED | projects pages + API |
| Gallery / documents | IMPLEMENTED – RUNTIME UNVERIFIED | R2 upload paths |
| Project compare | IMPLEMENTED – RUNTIME UNVERIFIED | `/projects/compare` |
| Payment plans as first-class entity | PARTIALLY IMPLEMENTED | Fields/json on projects; no separate plans module |

## D. Communication

| Feature | Status | Evidence |
|---------|--------|----------|
| WhatsApp templates + send | IMPLEMENTED – RUNTIME UNVERIFIED | `/api/whatsapp` |
| WhatsApp Blaster campaigns | IMPLEMENTED – RUNTIME UNVERIFIED | blaster routes + jobs |
| SMS Twilio | IMPLEMENTED – RUNTIME UNVERIFIED | `/api/sms` + env |
| Email Resend | IMPLEMENTED – RUNTIME UNVERIFIED | `/api/email`, report emails |
| Native dial + auto call log | IMPLEMENTED – RUNTIME UNVERIFIED | mobile dialer + `/api/calls/log` |
| Device call log sync | IMPLEMENTED – RUNTIME UNVERIFIED | `agent_call_logs` |
| Call recording storage | NOT IMPLEMENTED | Durations/logs only; no recording files |
| AI calling / transcription | NOT IMPLEMENTED | — |
| WATI/Gupshup/Exotel | NOT IMPLEMENTED | — |

## E. HRMS

| Feature | Status |
|---------|--------|
| Full HRMS (attendance biometric, leave, payslips, eSSL) | NOT IMPLEMENTED |
| GPS “attendance” via location tracking | PARTIALLY IMPLEMENTED (field tracking, not payroll attendance) |
| Salary history / incentives / appraisals | IMPLEMENTED – RUNTIME UNVERIFIED (comp adjacent, not HRMS) |

## F. Reports / analytics

| Feature | Status | Notes |
|---------|--------|-------|
| Calling report | IMPLEMENTED – RUNTIME UNVERIFIED | Combined CRM + data + lead-matched device |
| Sources / funnel / team / revenue | IMPLEMENTED – RUNTIME UNVERIFIED | Report routes + UI |
| Admin dashboard / morning brief | IMPLEMENTED – RUNTIME UNVERIFIED | Deep components |
| CPL / CPA ad cost accounting | PARTIALLY IMPLEMENTED / ASSUMED incomplete | Meta insights sync exists; full finance CPL not verified |
| Metrics from DB vs mock | ASSUMED DB-backed | Services query Drizzle; no mock dashboard factories found in core paths |

## G. Admin / access

| Feature | Status |
|---------|--------|
| User CRUD + delete reassign | IMPLEMENTED – RUNTIME UNVERIFIED |
| Roles admin/manager/agent | VERIFIED in code |
| Custom dynamic RBAC UI | PARTIALLY IMPLEMENTED (`user_roles` table lightly used; role is text on users) |
| Audit logs | IMPLEMENTED – RUNTIME UNVERIFIED |
| Assignment rules / agent targets / pipeline stages settings | IMPLEMENTED – RUNTIME UNVERIFIED |
| Location tracking admin | IMPLEMENTED – RUNTIME UNVERIFIED |
| Calling data pool admin | IMPLEMENTED – RUNTIME UNVERIFIED |

## Mobile-specific

Force update gate, offline queues, bulletproof tracking, dial pad, calling data queue, location consent — **IMPLEMENTED – RUNTIME UNVERIFIED**.
