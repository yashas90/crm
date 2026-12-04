# 16 — Business Decision Register

Statuses: **CONFIRMED EXISTING RULE** | **PROPOSED** | **REQUIRES MANAGEMENT INPUT** | **APPROVED** | **REJECTED**  
Phase 2 marks no item **APPROVED**. Phase 3 rulings are in the section below this table. Original option text is kept.

| Decision ID | Module | Question | Existing behavior | Evidence | Problem | Options | Recommended | Impact | Status |
|-------------|--------|----------|-------------------|----------|---------|---------|-------------|--------|--------|
| D-LEAD-01 | Lead | Status vs pipeline stage source of truth? | Both exist | Schema + SALE-001 | UX confusion; D2 smoke | A Keep dual B Stage-only C Status-only | A + clearer UI mapping. Stage-only and status-only are superseded | Med tech | APPROVED — keep both. `lead_status` is authoritative. `pipeline_stage` stays separate |
| D-LEAD-03 | Lead | Duplicate beyond 409 reject? | phone_key block | LEAD-006 RV | No merge | A Keep reject B Suggest merge C Auto-merge | B is superseded. Approved choice is A | High sales | APPROVED — keep 409 rejection. No merge |
| D-LEAD-04 | Lead | Allocation model? | Round-robin/rules | LEAD-008 invariant | Workload imbalance claims | A Keep B Workload-aware C Manual only | Workload flag is not approved | High | APPROVED — keep existing round-robin |
| D-LEAD-05 | Lead | Intent scoring weight policy? | Job exists | LEAD-009 | Opaque | Define weights / freeze | Propose transparent weights | Med | REQUIRES MANAGEMENT INPUT |
| D-LEAD-07 | Lead | Lost/NA recycle timing? | Age-out jobs | LEAD-015 | Unclear ops policy | Document days + owners | Confirm current job params | Med | REQUIRES MANAGEMENT INPUT |
| D-LEAD-08 | Lead | Response SLA targets? | Tasks/SLA partial | ADMIN-005 | No standard | Define minutes by source | Hot leads &lt;15m is not approved | High | APPROVED FOR A FUTURE BATCH — keep the existing first-contact SLA. Escalate after 30 configured working minutes. A verified contact attempt stops that timer. Notify the manager inside the CRM only. Reassignment starts a new timer. Do not reassign automatically. Which stored call events count as verified is not approved |
| D-CALL-02 | Call | Change talk-time formula? | ADR-004 + MIN_TALK_SECONDS | CALL-004 | OEM variance KI-04 | A Freeze B Adjust threshold | **A Freeze** | Critical trust | CONFIRMED EXISTING RULE (recommend freeze) |
| D-CALL-05 | Call | Adopt Exotel? | Native dialer | CALL-008 MISSING | No cloud trunk/recording | A Stay native B Exotel C Hybrid | C Hybrid | High cost | REQUIRES MANAGEMENT INPUT |
| D-CALL-04 | Call | Recording retention/consent? | N/A | — | Legal | Define days + consent gate | 90d + consent | Legal | REQUIRES MANAGEMENT INPUT |
| D-MKT-01 | Mkt | Track ad spend in CRM? | PARTIAL REPORT-007 | Audit | No CPL | A Yes APIs B Spreadsheet C Out of scope | A | Revenue | REQUIRES MANAGEMENT INPUT |
| D-MKT-02 | Mkt | Attribution window? | Source on lead | — | Multi-touch unknown | First/last/linear | Last non-direct | Med | REQUIRES MANAGEMENT INPUT |
| D-COMM-01 | Comm | Shared WA inbox? | Per-send | COMM-001 | Missed replies | A Keep B Shared inbox | B | Ops | REQUIRES MANAGEMENT INPUT |
| D-COMM-03 | Comm | BSP vs Meta Cloud? | Meta path | COMM-006 | Ops cost | A Meta B WATI C Gupshup | A until proven need. B and C are not approved | Cost | APPROVED — retain existing Meta WhatsApp. No new provider |
| D-COMM-02 | Comm | Allow blast automation scale-up? | Blaster + lock | Outbox deferred | Duplicate sends | A Freeze scale B After outbox | **B** | Risk | PROPOSED |
| D-VISIT-02 | Visit | New attendance rules? | GPS zones | VISIT-003 | — | A Keep B Change | **A** until HRMS | Policy | CONFIRMED EXISTING RULE (recommend keep) |
| D-SALE-01 | Sale | Visit credit rules? | Partial | — | Attribution disputes | Define first-visit evidence | Require check-in + manager | High | REQUIRES MANAGEMENT INPUT |
| D-SALE-03 | Sale | First-class booking entity? | Units status | Schema | Reporting clarity | A Keep units B New bookings table | Investigate A first | High tech | REQUIRES MANAGEMENT INPUT |
| D-SALE-04 | Sale | Booking approval gates? | Approvals exist | SALE-007 | Inconsistent | Define required approvers | Manager + admin finance | Med | REQUIRES MANAGEMENT INPUT |
| D-COMP-01 | Comp | Change TCF/incentive formulas? | API services | Invariants | — | Freeze vs redesign | **Freeze** | Critical | CONFIRMED EXISTING RULE |
| D-FIN-01 | Finance | Commission recognition event? | Missing | SALE-009 | Cash timing | Booking/registration/receipt | Registration+receipt | High | REQUIRES MANAGEMENT INPUT |
| D-FIN-03 | Finance | CRM vs accounting SoR? | None | — | Scope creep | A Tracker only B Full books | **A** | Cost | PROPOSED |
| D-HR-01 | HRMS | Build full HRMS in CRM? | MISSING | HRMS-001 | Large build | A Full B Attendance+export C External HRMS | B then C | Very high | REQUIRES MANAGEMENT INPUT |
| D-HR-02 | HRMS | eSSL source of truth? | Unknown API | — | Integration risk | Verify vendor | Spike before build | High | REQUIRES MANAGEMENT INPUT |
| D-ROLE-01 | Access | Add HR/Finance roles? | 3 roles | AUTH-004 | Persona pressure | A Personas on 3 roles B New roles | A short-term | Auth redesign risk | REQUIRES MANAGEMENT INPUT |
| D-AUTH-01 | Auth | Remove register stub? | STUB | AUTH-007 | Confusion | Remove vs enable | Remove subject to approval | Low | REQUIRES MANAGEMENT INPUT |
| D-AI-02 | AI | Autonomic customer WA? | None | — | Brand risk | Never / human approve | Human approve always | High | APPROVED — human-approved suggestions and drafts. No autonomous material actions |
| D-PLAT-01 | Eng | Approve outbox migration? | Deferred | phase-1c/06 | Dup notifies | Approve/defer | Approve before WA scale | Eng | REQUIRES MANAGEMENT INPUT |
| D-PLAT-02 | Eng | Push for CI standalone verify? | Workflow ready | KI-10 | Blocker | Authorize push | Yes | Eng | REQUIRES MANAGEMENT INPUT |

## Confirmed existing (no re-ask)

Phone_key, round-robin ownership of allocation, lead-matched talk-time, three roles at DB, single-tenant, marketplace separation, scheduler mode ownership.

## Phase 3 management rulings

Recorded from the Phase 3 instruction. Historical option text above is unchanged except the status column.

| ID | Approved now | Still open |
|----|--------------|------------|
| D-LEAD-01 | Keep `lead_status` and `pipeline_stage` separate. `lead_status` is the status field | Display copy only |
| D-LEAD-03 | Keep phone duplicate rejection. No merge | None for this question |
| D-LEAD-04 | Keep round-robin | Workload allocation is not approved |
| D-LEAD-08 | Existing first-contact SLA stays. A future batch uses 30 configured working minutes, a verified contact attempt, an internal manager notice, a new timer on reassignment, and no automatic reassignment | Which stored call rows count as a verified contact attempt |
| D-COMM-03 | Keep Meta WhatsApp. Do not add a provider | Inbox and automation scale stay on their own IDs |
| D-AI-02 | Suggestions and drafts need a person. No autonomous material action | Provider and recording consent |

## Phase 3A conditional development acceptance

Management accepted Phase 3A for continued local development on 2026-12-04 at commit `6b10b5a9ddb3bd6833fc3746976a162fb74235bc` on `phase-3-lead-management`. Production deployment is not authorized. The production release blockers in `product-roadmap/RELEASE_BLOCKERS.md` stay open.

## Phase 3B follow-up rulings

There is no separate decision ID for follow-ups. The earlier proposal that a manager must approve an exception is superseded. Local implementation is recorded in `phase-3b/`.

Approved on 2026-12-04, including the later duration and lifecycle rulings. The SQL in `phase-3b/15_FINAL_SCHEMA_APPROVAL_CANDIDATE.md` is not approved to run, and exception rows are not implemented.

- A dedicated `lead_follow_up_exceptions` table is approved in principle.
- Duration is a whole number of elapsed hours from 1 to 168. Default 48. The server sets the timestamps. The reason is mandatory.
- An authorized executive may record an exception. Manager approval is not required. Existing viewers can read history. No new role.
- Enforcement applies to `qualified` and `negotiation` on create, on entry, on a move between them, and on follow-up completion.
- Reassignment invalidates the current exception. A valid follow-up or an eligible visit resolves it. Leaving either covered status closes it. Soft delete closes it. A move between the two does not.
- Overlapping active exceptions are rejected. A later exception needs a new reason. History is kept. A closed row is not reopened.
- At exactly expiry the exception is invalid and the lead returns to review if nothing else is valid. No expiry job, customer message, or automatic reassignment.
- Existing leads without a next action stay review-only.
- The shipped code still enforces only `qualified` and still rejects a nonblank reason. Management approved `leads.assignment_episode_id` in principle so a history-less reassignment can rotate identity without a new `lead_assignments` row. The migration SQL is not approved to run.

## Approved for a future Phase 3C batch, not implemented

See D-LEAD-08. No schema change is approved. No automatic customer or push notification is approved.

These are recorded for later modules and are not Phase 3A implementation:

- Daily and monthly sales-executive targets may be configured. Site-visit confirmation stays manual. Existing sales attribution stays. D-SALE-01 credit rules are not decided by the confirmation rule.
- Commission recognition is defined per developer agreement. That agreement is not approved here. D-COMP-01 payout formulas stay.
- Premium light and dark CRM visuals apply when a design batch is approved. This phase does not restyle unrelated screens.
- Work stays local. No production deploy, marketplace, standalone HRMS, payroll, or Exotel in the current roadmap. D-CALL-05 and D-HR-01 are not closed as permanent architecture choices.
