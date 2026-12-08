# Approved Business Decisions

Phase 3 management rulings are included. Open operational details are listed and are not approved.

## Confirmed

| ID | Rule | Source |
|----|------|--------|
| — | Phone identity is last-10 / `phone_key` | `BUSINESS_INVARIANTS.md` |
| D-LEAD-04 | Assignment stays the existing round-robin and assignment rules | Phase 3 management ruling |
| D-LEAD-01 | `lead_status` is authoritative. `pipeline_stage` stays a separate field | Phase 3 management ruling |
| D-LEAD-03 | Duplicate phones stay a 409 rejection. Records are not merged | Phase 3 management ruling |
| D-CALL-02 | Calling reports stay lead-matched talk-time | ADR-004 |
| D-COMP-01 | TCF, incentive, and appraisal formulas stay in API services | Invariant, reconfirmed |
| D-COMM-03 | WhatsApp stays on the existing Meta integration. No new provider | Phase 3 management ruling |
| D-AI-02 | Suggestions and drafts require a person. No autonomous material business action | Phase 3 management ruling |
| — | Site-visit public token and GPS check-in stay API-owned | Invariant |
| — | Roles remain `admin`, `manager`, and `agent` | Invariant |
| — | Single tenant via `SINGLE_TENANT_ORG_ID` | ADR-002 |
| — | Web auth is HttpOnly cookie. Mobile auth is Bearer in SecureStore | ADR-003 |
| — | `SCHEDULER_MODE` plus exclusive job locks | ADR-005 |
| — | Marketplace stays out of this repository | ADR-006 |
| — | Destructive DB operations fail closed on disposable names only | ADR-007 |
| — | Lead notes contract is `POST /api/leads/:id/notes` | Phase 2.1 |

## Approved for a later module, not built in Phase 3

| Topic | Ruling | Not decided |
|-------|--------|-------------|
| Sales targets | Daily and monthly executive targets may be configured | Where the numbers are stored, and who edits them |
| Site visits | Confirmation stays manual | D-SALE-01 credit rules |
| Sales attribution | Existing rules stay | — |
| Commission | Recognition is defined per developer agreement | The agreement contents. D-FIN-01 is not a formula yet |
| Design | Premium, light and dark, reusable system, responsive web and native mobile | Applying it outside a lead batch |
| Roadmap exclusions | No production deploy from this work, no marketplace, no standalone HRMS or payroll, no Exotel in the current roadmap | D-CALL-05 and D-HR-01 as permanent choices |

## Phase 3B local acceptance

On 2026-12-08 management conditionally accepted Phase 3B for local development at `f9b4c65c2c50e0b6db280627f692dcf7c5ce33ab`.

Accepted: `qualified` and `negotiation` next-action enforcement; whole-hour exceptions from 1 to 168, default 48; `leads.assignment_episode_id`; migration 0073 on the isolated test database only. Production cutover is not accepted. The earlier sentence in the follow-up row that says persistence is not implemented is historical and is superseded for the isolated baseline only.

D-LEAD-08 contact eligibility is now D-3C-02. Management approved successful and genuine unsuccessful outbound attempts, and excluded manual, incoming, technical, and previous-episode events. The phase-3 proposal list is still not the approval. No current `call_records` writer meets D-3C-02. See `phase-3c/18_CONTACT_EVENT_PROVENANCE_AND_EPISODE_BINDING.md`.

D-3C-01 and D-3C-03 through D-3C-07 are approved in `phase-3c/17_APPROVED_MANAGEMENT_DECISIONS.md`. The provider half of D-3C-08 is superseded by personal SIM calling. D-3C-09, D-3C-10, and D-3C-11 are pending. Device evidence is not an approved way to satisfy D-3C-02. The escalation is not built.

## Partially approved

| ID | Approved | Still required before build |
|----|----------|-----------------------------|
| D-LEAD-08 | Existing first-contact SLA stays. A future batch may escalate after 30 configured working minutes, stop on a verified contact attempt, notify the manager inside the CRM, start a new timer on reassignment, and must not reassign automatically | Which stored events count as a verified contact attempt. No schema is approved |
| Follow-ups | Covered statuses are `qualified` and `negotiation`. Enforce a future follow-up, an eligible visit, or a temporary exception on create, on entry, on a move between the two statuses, and on follow-up completion. Duration is a whole number of elapsed hours from 1 to 168, default 48, with server timestamps. Reason mandatory. No manager approval and no new role. Reassignment, a scheduled follow-up, an eligible visit, leaving either status, and soft delete close the current exception. A move between the two statuses does not. Closed rows do not reopen. Expiry is exclusive. No expiry job and no customer message. Existing gaps stay review-only. A dedicated exception table and `leads.assignment_episode_id` are approved in principle. History-less reassignment rotates that UUID and does not add assignment history | The SQL in `phase-3b/15_FINAL_SCHEMA_APPROVAL_CANDIDATE.md` is not approved to run. Persistence is not implemented. The shipped code still covers only `qualified` |

## Still not approved

D-LEAD-05, D-LEAD-07, D-CALL-04, D-CALL-05, D-MKT-01, D-MKT-02, D-COMM-01, D-COMM-02, D-SALE-01, D-SALE-03, D-SALE-04, D-FIN-01, D-FIN-03, D-HR-01, D-HR-02, D-ROLE-01, D-AUTH-01, D-PLAT-01, D-PLAT-02.

The earlier recommendation to suggest a merge on duplicate phones (D-LEAD-03 option B) is superseded. The earlier recommendation of a 15-minute hot-lead SLA (D-LEAD-08) is not approved.
