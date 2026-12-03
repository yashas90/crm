# 13 — UI/UX Audit (Web)

**Evidence:** `apps/web/src/app` (~68 pages), components inventory. No redesign. Screenshots not captured (no local synthetic UI session this phase).

## Design system

- Tailwind + shadcn-style components
- Dual UI: `@propninja/ui` + local `components/ui`
- Brand cream/navy on web; `@propninja/brand` package unused
- Neubrutal accents present in some components

## Navigation

Sidebar role-filtered (`components/layout/sidebar.tsx`). Major areas: Dashboard, Leads, Pipeline, Tasks, Projects, Site visits, Bookings, Documents, Calling data, WhatsApp, Locations, Reports, Analytics, Users, Settings, TCF, Incentives, Leaderboard, Performance, Approvals.

## Screen inventory (groups)

| Area | Routes (examples) | Depth |
|------|-------------------|-------|
| Auth | /login, forgot/reset; register stub | Solid / stub |
| Leads | /leads, /leads/[id] | Deep |
| Pipeline/Tasks/SLA | /pipeline, /tasks, /sla | Deep/Solid |
| Projects | /projects, new, [id], compare | Deep |
| Visits | /site-visits, reports; public /sitevisit/[token] | Deep |
| Comms | /whatsapp/* | Deep |
| Tracking | /locations/* | Deep |
| Reports | /reports/* , /analytics | Deep |
| Sales ops | /tcf/*, /incentives/*, /approvals, /appraisals, /leaderboard | Deep |
| Admin | /users/*, /settings/*, /calling-data | Deep |
| Public | /download, /privacy, /status | Solid |

## UX issues (code-observed)

| Issue | Severity | Evidence |
|-------|----------|----------|
| Middleware cookie gaps for locations/calling-data | Medium | middleware.ts |
| Register disabled | Informational | register page |
| Inconsistent empty/loading patterns | Low | Mixed skeletons |
| Dense admin Meta settings page | Low | ~1259 LOC page |

## Accessibility

Not systematically audited. **ASSUMED** gaps (icon-only controls, contrast in dark sections).
