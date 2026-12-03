# 16 — Business Decision Register

Statuses: **CONFIRMED EXISTING RULE** | **PROPOSED** | **REQUIRES MANAGEMENT INPUT** | **APPROVED** | **REJECTED**  
Phase 2 marks no item **APPROVED**.

| Decision ID | Module | Question | Existing behavior | Evidence | Problem | Options | Recommended | Impact | Status |
|-------------|--------|----------|-------------------|----------|---------|---------|-------------|--------|--------|
| D-LEAD-01 | Lead | Status vs pipeline stage source of truth? | Both exist | Schema + SALE-001 | UX confusion; D2 smoke | A Keep dual B Stage-only C Status-only | A + clearer UI mapping | Med tech | REQUIRES MANAGEMENT INPUT |
| D-LEAD-03 | Lead | Duplicate beyond 409 reject? | phone_key block | LEAD-006 RV | No merge | A Keep reject B Suggest merge C Auto-merge | B | High sales | REQUIRES MANAGEMENT INPUT |
| D-LEAD-04 | Lead | Allocation model? | Round-robin/rules | LEAD-008 invariant | Workload imbalance claims | A Keep B Workload-aware C Manual only | A default; B flag | High | REQUIRES MANAGEMENT INPUT |
| D-LEAD-05 | Lead | Intent scoring weight policy? | Job exists | LEAD-009 | Opaque | Define weights / freeze | Propose transparent weights | Med | REQUIRES MANAGEMENT INPUT |
| D-LEAD-07 | Lead | Lost/NA recycle timing? | Age-out jobs | LEAD-015 | Unclear ops policy | Document days + owners | Confirm current job params | Med | REQUIRES MANAGEMENT INPUT |
| D-LEAD-08 | Lead | Response SLA targets? | Tasks/SLA partial | ADMIN-005 | No standard | Define minutes by source | Hot leads &lt;15m | High | REQUIRES MANAGEMENT INPUT |
| D-CALL-02 | Call | Change talk-time formula? | ADR-004 + MIN_TALK_SECONDS | CALL-004 | OEM variance KI-04 | A Freeze B Adjust threshold | **A Freeze** | Critical trust | CONFIRMED EXISTING RULE (recommend freeze) |
| D-CALL-05 | Call | Adopt Exotel? | Native dialer | CALL-008 MISSING | No cloud trunk/recording | A Stay native B Exotel C Hybrid | C Hybrid | High cost | REQUIRES MANAGEMENT INPUT |
| D-CALL-04 | Call | Recording retention/consent? | N/A | — | Legal | Define days + consent gate | 90d + consent | Legal | REQUIRES MANAGEMENT INPUT |
| D-MKT-01 | Mkt | Track ad spend in CRM? | PARTIAL REPORT-007 | Audit | No CPL | A Yes APIs B Spreadsheet C Out of scope | A | Revenue | REQUIRES MANAGEMENT INPUT |
| D-MKT-02 | Mkt | Attribution window? | Source on lead | — | Multi-touch unknown | First/last/linear | Last non-direct | Med | REQUIRES MANAGEMENT INPUT |
| D-COMM-01 | Comm | Shared WA inbox? | Per-send | COMM-001 | Missed replies | A Keep B Shared inbox | B | Ops | REQUIRES MANAGEMENT INPUT |
| D-COMM-03 | Comm | BSP vs Meta Cloud? | Meta path | COMM-006 | Ops cost | A Meta B WATI C Gupshup | A until proven need | Cost | REQUIRES MANAGEMENT INPUT |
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
| D-AI-02 | AI | Autonomic customer WA? | None | — | Brand risk | Never / human approve | Human approve always | High | PROPOSED |
| D-PLAT-01 | Eng | Approve outbox migration? | Deferred | phase-1c/06 | Dup notifies | Approve/defer | Approve before WA scale | Eng | REQUIRES MANAGEMENT INPUT |
| D-PLAT-02 | Eng | Push for CI standalone verify? | Workflow ready | KI-10 | Blocker | Authorize push | Yes | Eng | REQUIRES MANAGEMENT INPUT |

## Confirmed existing (no re-ask)

Phone_key, round-robin ownership of allocation, lead-matched talk-time, three roles at DB, single-tenant, marketplace separation, scheduler mode ownership.
