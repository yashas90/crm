# 06 — Business Rules Audit

Rules extracted from services. **Do not change.** Hardcoded vs configurable noted.

## Lead ownership & visibility

| Rule | Location | Configurable? | Notes |
|------|----------|---------------|-------|
| Agents see/edit assigned leads | `permissions.ts` `canViewLead` | Role matrix | Managers with `leads:view` treated team/org-wide |
| Admins see all | `roleHasPermission` admin bypass | No | Hardcoded |
| Single org for all queries | `SINGLE_TENANT_ORG_ID` | Constant | Multi-tenant schema unused |

## Assignment

| Rule | Location | Configurable? |
|------|----------|---------------|
| Assignment rules strategies | `leadAssignmentService` + `lead_assignment_rules` | Yes (settings UI) |
| Round-robin state | `assignment_rule_state` | Yes |
| Bulk assign / reshuffle | leads routes | Admin/manager gated |
| User delete reassigns leads | `userDeleteReferences` / delete flow | Hardcoded cleanup |

## Duplicates

| Rule | Location | Configurable? |
|------|----------|---------------|
| Phone last-10 / `phone_key` uniqueness | `leadPhone`, leads indexes | Hardcoded algorithm |
| Import merge/reassign options | `leadImportService` | Per-import options |
| Call log lead resolve by last-10 | `resolveLeadIdByPhone` | Hardcoded |

## Lead status / aging

| Rule | Location | Configurable? |
|------|----------|---------------|
| Promote new→contacted on call | `promoteNewLead` | Hardcoded |
| Age-out new leads job | `ageOutNewLeads` job | Timing in job |
| NA pool release | `na-pool-release` job | Timing |
| Soft-delete then purge | purge jobs | Intervals |
| Apply new status on assign | `applyNewStatusOnAssign` | Flags on import/assign |

## Calls & reporting

| Rule | Location | Configurable? |
|------|----------|---------------|
| Answered requires measurable talk (≥3s default) | `callMetrics` `MIN_TALK_SECONDS` | Env override |
| Report: lead-linked CRM + data + lead-matched device | `loadCombinedCallEvents` | Hardcoded flags |
| Personal phone excluded | last-10 vs `users.personal_phone` | Per-user field |
| Agents only see own call report scope | `callsReportScope` | Role |
| Managers org-wide reports | `canViewOrgWideReports` | Hardcoded single-tenant policy |

## Site visits

| Rule | Location | Configurable? |
|------|----------|---------------|
| Public token actions | `siteVisitPublicService` | Token on visit |
| Check-in geofence | zones + tracking service | Zone config |
| Reminders 24h/2h/30m | visit_reminders + job | Hardcoded kinds |

## Incentives / TCF

| Rule | Location | Configurable? |
|------|----------|---------------|
| Incentive slabs / profiles | incentive tables + service | Admin UI |
| Approval workflows | `approvalService` + jobs | Status machine |
| Disbursement is record-keeping not bank payout | UI copy / service | No payment rail |

## Tracking

| Rule | Location | Configurable? |
|------|----------|---------------|
| Work-hours tracking window | `TRACKING_*` env + settings | Env + DB settings |
| Retention purge | `TRACKING_RETENTION_DAYS` | Env |
| Missing/uninstall alerts | tracking health job | Thresholds env |

## Consistency risks

1. Frontend permission strings may exceed what API enforces for some modules (**ASSUMED** — matrix has unused keys).
2. Demo auth documented as login bypass but **not wired** in `auth` login (**VERIFIED**).
3. Dual BullMQ + in-process jobs may double-fire (**VERIFIED** code path).
