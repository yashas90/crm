# Phase 3A product requirements completeness

Status: **PHASE 3A READY FOR CONDITIONAL DEVELOPMENT ACCEPTANCE**

Phase 3A is not management-accepted. Phase 3B and Phase 3C were not started. No schema or migration was added.

Starting HEAD: `55f6124709e6891215234d9231d1a59596a214dd` on `phase-3-lead-management`.

## Site visit list matches the header

- Existing implementation: header and tab both call `GET /api/site-visits`.
- Cause: a failed list, including the anonymous 100/minute limit applied to a signed-in cookie, was rendered as zero visits. The tab also used a different page size from the header, so the two queries did not share one result.
- Change: both use `leadSiteVisitsParams` (`leadId`, page size 50). The tab shows loading, the error with retry, or the returned rows. Only a verified access token skips the anonymous IP limit. An unverified cookie or bearer token still consumes that limit. Agent visit rows stay limited to that agent's own visits.
- Files: `apps/api/src/middleware/rateLimit.ts`, `apps/web/src/hooks/use-site-visits.ts`, `apps/web/src/components/site-visits/lead-site-visits-panel.tsx`, `apps/web/src/components/leads/lead-engagement-summary.tsx`.
- Web: Implemented and verified after the rate-limit correction. Admin and the manager, on the same Horizon Heights lead, each saw "Site visit booked" together with "1 visit(s) for this lead". The agent's own lead showed no booked visit and "0 visit(s) for this lead".
- Mobile: Implemented but runtime unverified. The visits tab distinguishes loading and error from an empty list.
- API: Existing and verified by route tests for admin, manager, and agent filters.
- Tests on 2026-12-04: API 50 passed, web 4 passed, database safety 21 passed, mobile API isolation 6 passed. `pnpm lint` exited 0 with 44 existing web warnings. `tsc --noEmit` exited 0 for types, database, API, web, and mobile. The full `pnpm test` suite was not run.
- Limitation: completed and cancelled rows are shown when the API returns them. Confirmation and attribution rules were not changed.

## Lead command centre

- Existing implementation: scope tabs, stage tabs, source chips, search, advanced filters, server counts, and a paginated table.
- Change: heading hierarchy and four summary buttons (all, my leads, new, overdue) bound to those existing views and `useLeadTabCounts`.
- Files: `apps/web/src/components/leads/lead-workspace-metrics.tsx`, `apps/web/src/app/(dashboard)/leads/leads-page-view.tsx`.
- Web: Implemented and verified for the admin session. All leads showed 100, my leads 0, new 0, overdue 1. Search for a name reduced the view to 13. Choosing my leads then showed 0. Pagination controls were present.
- Mobile: Existing inbox, search, filters, and empty/error states were left in place. Native runtime unverified.
- API: Existing and verified. Counts come from `/api/leads/tab-counts`. The browser does not download every lead to compute them.
- Screenshots: `screenshots/final-acceptance/`.
- Limitation: the existing Team scope remains. It was not given a new meaning. Manager-wide visibility was not changed. Source chips still scroll.

## Customer detail, timeline, and notes

- Existing implementation: detail page, activity timeline, notes `POST /api/leads/:id/notes`, follow-ups, calls, and site visits.
- Change: a customer overview for status, owner, source, project, next action, and location. Notes require text, ignore a second submit while saving, and show a save error. Timeline events are ordered by stored timestamp, then id. Timeline colors use theme tokens.
- Files: `apps/web/src/app/(dashboard)/leads/[id]/page.tsx`, `apps/web/src/components/leads/lead-activity-timeline.tsx`.
- Web: Implemented and verified for the overview, note helper, and site-visit section. The timeline test renders a reversed fixture and the same fixture again. Newest time comes first. Equal timestamps break by id. The second render matches the first.
- Mobile: Existing notes already refuse an empty or in-flight save. Site-visit loading and error states were added and not run on a device.
- API: Existing. No new timeline table. Events are the lead's stored activities plus the existing section queries.
- Limitation: history that was never stored is not invented. Campaign detail stays in the existing ad panel. The calls chart remains a dynamic import.

## Authorization and duplicate identity

- Existing implementation: 409 `LEAD_DUPLICATE_PHONE`, and `existingLeadId` only when `canViewLead` allows it.
- Change: none in this batch. The duplicate form link remains.
- Web: Existing. A new duplicate submit was not repeated in the 2026-12-04 recovery. The 409 contract test passed.
- API: Anonymous requests without a verified token receive 401 and consume the anonymous limit. Admin saw 100 leads and 0 own leads. The manager saw the same 100 and 0, which is the existing org-wide manager view, not a team restriction. Agent One saw 34 and 34. Opening another agent's lead showed "Lead not found." The assigned lead opened with overview, notes validation, and timeline.
- Limitation: no teams table was added. Manager visibility was not narrowed.

## Performance

| Dataset | Environment | Iterations | List median / p95 / max | Search median / p95 / max | Status filter median / p95 / max | Counts median / p95 / max | Errors |
|---------|-------------|------------|-------------------------|---------------------------|----------------------------------|---------------------------|--------|
| 1,000 added, then deleted | API `127.0.0.1:3012`, PostgreSQL 18.4 `127.0.0.1:5434` | 20 | 29.6 / 39.4 / 61.7 ms | 28.6 / 36.5 / 44.2 ms | 30.0 / 36.3 / 40.3 ms | 17.1 / 19.2 / 21.3 ms | none |
| 10,000 added, then deleted | same | 20 | 29.5 / 49.0 / 61.8 ms | 29.4 / 30.9 / 45.6 ms | 29.2 / 35.5 / 41.2 ms | 15.0 / 32.0 / 50.2 ms | none |
| 100,000 | not run | — | — | — | — | — | — |

Page size was 25. List payload was about 15 KB. Count payload was about 222 bytes. Detail for one 1,000-dataset lead was median 17.1 ms, p95 24.7 ms, max 26.6 ms, about 1.4 KB. The 1,000-row source count used `leads_lead_source_idx` and executed in 0.289 ms. The 10,000-row status count used a bitmap index scan and executed in 2.645 ms. Benchmark rows were deleted. Remaining benchmark rows: 0.

100,000 leads were not loaded. After the 10,000 run, free physical memory was about 4,455 MB and free commit was about 5,580 MB. The machine had previously reached the commit limit during signed-in browsing, so the larger load was not started.

## Not in this phase

- Phase 3B mandatory follow-up enforcement: blocked for this phase by the approved batch boundary.
- Phase 3C manager escalation: blocked for this phase by the approved batch boundary.
- New lead statuses, teams, indexes, and schema: not added.
- Native Expo visual QA: blocked by infrastructure. No emulator was available.
