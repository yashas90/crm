# 10 — HRMS and Payroll PRD

## Reality check

HRMS-001 is **MISSING**. CRM is **not** a full HRMS today (`PROJECT_CONTEXT`). Reusable foundations:

| Existing | Reuse for |
|----------|-----------|
| `users`, roles, teams | Employee master |
| Tracking GPS / devices | Field attendance signal (not biometric SoR) |
| TCF / incentives / appraisals / targets / leaderboard | Performance variable pay |
| `salary_history` (HRMS-002) | Comp history adjacent to payroll |
| Approvals | Leave/payroll approval patterns |

## Proposed architecture (design only)

**Employee lifecycle:** recruitment → offer → join → onboard → documents → hierarchy → confirmation → PIP → resignation/notice → termination → exit.  
**Attendance:** biometric (eSSL / eTimeTrackLite — **API unknown, verify**), GPS optional, shifts, weekly off, holidays, late/half-day, leave, regularization, LOP, approvals, corrections.  
**Payroll:** CTC structure, gross/basic/allowances, statutory deductions, LOP, incentives, reimbursements, net, payslips, approval, history.  
**Performance:** daily activity, call/talk/visit/sales targets, TCF, incentives, scorecards, manager reviews — largely **extend existing** SALE/REPORT/TRACK.

## Integration stance

Prefer integrating eSSL/eTimeTrackLite as attendance source of truth over reverse-engineering device protocols blindly. Prefer external statutory payroll/accounting if management already runs one — CRM may export incentives + attendance.

## Strategy

NEW module after decision sheets (D-HR-*); KEEP tracking/incentive as ops performance, not replace them with HRMS duplicates.
