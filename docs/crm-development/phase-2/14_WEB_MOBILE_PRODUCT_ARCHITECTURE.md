# 14 — Web and Mobile Product Architecture

## Verified counts (Phase 2 inspection)

| Surface | Count | Path |
|---------|------:|------|
| Web `page.tsx` total | **68** | `apps/web` |
| Dashboard pages | **~60** | `(dashboard)/` |
| Auth pages | 4 | login/register/forgot/reset |
| Public/misc | 4 | status, privacy, download, sitevisit token |
| Mobile screens | **32** | `apps/mobile/src/screens` |

## Role → task map (existing roles)

| Role | Primary web | Primary mobile |
|------|-------------|----------------|
| Agent | My leads, dialer-adjacent via calling-data, tasks, visits | Leads, DialPad, CallLogs, SiteVisits, Today, WA |
| Manager | Team reports, approvals, pipeline, SLA | ManagerHome, TeamCallLogs, UserManagement (limited) |
| Admin | Settings, users, integrations, locations, calling-data, TCF/incentives | Overlap + TrackingStatus |

Proposed **personas** (not new DB roles): CEO, HR, Finance, Marketing — map to admin/manager views + future permission packs (D-ROLE-01).

## Friction observed (planning)

- Fragmented reports vs single CEO view.
- Booking via units less obvious than “Bookings” mental model.
- Dual lead lists (Leads / MyLeads) on mobile.
- Template systems split (WA vs message templates).
- Full browser E2E not re-run in Phase 1C — UI defects backlog deferred.

## Proposed UX architecture (no redesign implementation)

- Unified design system (`packages/ui` / brand adoption).
- Role-based nav (desktop management-first; mobile field-first).
- Consistent forms/tables/filters; accessible patterns.
- Reduce duplicate entry; deep-link from CEO → source report.

## Strategy

IMPROVE IA and consistency; no wholesale UI rewrite; mobile parity for manager finance/HR later.
