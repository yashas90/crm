# Phase 3A final security and acceptance gate

Date: 2026-12-04

Recommendation: **PHASE 3A READY FOR CONDITIONAL DEVELOPMENT ACCEPTANCE**

Phase 3A is not management-accepted. Phase 3B and Phase 3C have not started. No schema change, push, merge, or production deployment was made in this recovery.

Starting commit for this recovery: `35b781d94d61bda73f8312b35121c4edc3a66d32`.

## 1. Completed implementation

Already on the branch before this recovery:

- Site-visit header and tab share one query. A failed list is not shown as zero visits.
- Lead summary buttons use the existing tab counts. The browser does not download every lead to compute them.
- Customer overview, note validation, and timeline ordering use stored records.
- Mobile visit loading and error states are in the app. Native runtime was not launched.
- Duplicate create still returns 409. `existingLeadId` is included only when the caller can view that lead.

## 2. Verified security correction

Commit `9536c6ae4ae3415aeb813bf09304be0c8f0b50d9` requires `resolveAccessToken` before a request skips the anonymous 100/minute IP limit.

- A missing credential is anonymous.
- An arbitrary cookie is anonymous.
- A malformed bearer token, a bad signature, an expired token, a blocked token id, and a revoked session are anonymous.
- A verified cookie or bearer token skips the anonymous bucket and is then subject to the existing per-user limit.
- Login keeps its per-email failed-attempt limit and stays outside the anonymous IP counter.
- Refresh stays outside the anonymous IP counter. There is still no separate refresh limiter. That is an existing gap. No new threshold was added.
- Lead create, lead patch, call log, generic write, Meta webhook, document upload, and portal token limits were not changed.

The recovery re-ran the middleware chain tests. Source for those tests was unchanged from `9536c6a` except for documentation and screenshots. Result: 15 security tests, 6 rate-limit tests, and 2 login IP tests passed inside the 50 API tests below.

The isolated API process listening on port 3012 was started at 11:21 on 2026-12-04, after the security commit. It was not restarted again.

## 3. Completed browser checks

Isolated web `http://127.0.0.1:3010`, API `http://127.0.0.1:3012`, database `propninja_phase3a_test` on `127.0.0.1:5434`. Synthetic seed accounts only. Scheduler remained disabled. Ports 3000, 5432, and 5433 were not changed.

| Role | Workspace | Detail | Site visits | Permission note |
|------|-----------|--------|-------------|-----------------|
| Administrator | All leads 100, my leads 0, new 0, overdue 1 | Horizon Heights lead opened. Overview, note helper, and disabled empty save were present. | Header "Site visit booked" and tab "1 visit(s) for this lead" for 2026-12-10 11:00, Horizon Heights. | Assign and Edit were available. |
| Manager | All leads 100, my leads 0. Same org-wide visibility as admin. Not team-restricted. | Same lead. Overview, note helper, disabled empty save, Assign, and Edit were present. | Same header and the same one visit in the tab. | No teams table was added. |
| Agent | All leads 34, my leads 34, new 0, overdue 1. Signed in as Agent One. | Assigned lead opened. Overview showed Agent One. Empty note save stayed disabled. | Own lead: no booked header and "0 visit(s) for this lead". | Another agent's lead showed "Lead not found." Assign was not offered. Edit was offered on the assigned lead. |

A live duplicate form submit was not repeated. `duplicateLeadError.test.ts` passed, including the hidden and visible existing-lead id shapes.

## 4. Missing verification

- The duplicate form was not submitted again in the browser.
- Manager detail and site-visit screenshots contain a side-by-side emulation artifact. The page text was checked separately and was a single layout.
- The agent screenshot is a 941px-wide viewport, not a 1440px frame.
- The admin site-visit file is a dark frame of the follow-up section. The visit tab text was checked in the page, not in that file.
- Refresh has no dedicated limiter.

## 5. Development acceptance blockers

None remain inside the Phase 3A product scope. The security correction, the three role sessions, the site-visit consistency check, and the timeline regression are complete.

## 6. Production release blockers

These are reported for a management decision. This recovery does not waive them.

- Native mobile runtime and visual check. No emulator was launched. Mobile API isolation tests passed.
- 100,000-lead benchmark. Not attempted. Free physical memory during this recovery was about 5 GB, and free commit was already exhausted. The completed 1,000 and 10,000 results stay as previously measured.
- Linux standalone build. Not run.
- Full monorepo test suite. Not run.
- Concurrent production-like load. Not run.
- A separate refresh rate-limit policy, if management wants one. Not implemented here.

## Regression on 2026-12-04

| Command | Exit | Result |
|---------|------|--------|
| API vitest: rate limit security, rate limit, login IP, duplicate error, notes contract, site visits, public site visits, scheduler mode, job lock | 0 | 9 files, 50 tests |
| Web vitest: timeline ordering, site-visit panel | 0 | 2 files, 4 tests |
| `node scripts/assert-safe-database-target.test.mjs` | 0 | 21 tests |
| Mobile Jest `apiBaseUrl.test.ts` | 0 | 6 tests |
| `tsc --noEmit` for types, db, api, web, mobile | 0 | each package |
| `pnpm lint` | 0 | 7 tasks. Web reported 44 existing warnings. |

One combined TypeScript command was blocked by workstation antivirus before it started. The five package checks were then run individually and passed. Antivirus was not disabled.

## Timeline regression

`lead-activity-timeline.test.tsx` inserts a call, then a note and a status change that share one timestamp, then a later follow-up. The rendered order is follow-up, status change, note, call. The shared timestamp orders `act-a` before `act-b`. Rendering the reversed array produces the same titles. No extra events are created.

## Services

PostgreSQL 18 test cluster on `127.0.0.1:5434`, database `propninja_phase3a_test`. API health returned 200. Web login returned 200. The isolated web start script still sets a 2,048 MB heap. Existing PostgreSQL services on 5432 and 5433 were not modified.
