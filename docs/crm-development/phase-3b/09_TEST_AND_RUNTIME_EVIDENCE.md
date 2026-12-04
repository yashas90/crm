# Test and runtime evidence

Commands were run on 2026-12-04 from the repository root. `DATABASE_URL` and `REDIS_URL` were unset for the unit and route suites. Results below are the commands that were actually run.

## TypeScript

| Command | Exit |
|---------|------|
| `pnpm --filter @propninja/types exec tsc --noEmit` | 0 |
| `pnpm --filter @propninja/db exec tsc --noEmit` | 0 |
| `pnpm --filter @propninja/api exec tsc --noEmit` | 0 |
| `pnpm --filter @propninja/web exec tsc --noEmit` | 0 |
| `pnpm --filter @propninja/mobile exec tsc --noEmit` | 0 |

## Lint

`pnpm lint` exited 0. Seven tasks succeeded. API, web, types, and mobile were cache misses and were checked. Web reported 44 existing warnings. Mobile reported 2 existing warnings. No new error was reported in the follow-up files.

## API tests

`pnpm --filter @propninja/api exec vitest run` with the files listed here: 17 files, 86 tests, exit 0.

Included: `nextActionRequirement.test.ts` (16), `leads.nextAction.route.test.ts` (6), `rateLimit.security.test.ts` (15), `rateLimit.test.ts` (6), `loginIpRateLimit.test.ts` (2), `duplicateLeadError.test.ts` (2), `leads.notes.contract.test.ts` (3), `siteVisits.test.ts` (7), `publicSiteVisits.test.ts` (3), `schedulerMode.test.ts` (7), `jobExecutionLock.test.ts` (5), `leadStage.test.ts` (3), `leadAssignmentService.test.ts` (2), `metaFormAssignment.test.ts` (3), `leads.assignments.test.ts` (2), `leads.followup.test.ts` (1), `sla.test.ts` (3).

`src/lib/validators/leads.test.ts`: 20 tests, exit 0.

The decision tests use a fixed clock of `2026-12-04T10:00:00.000Z`. A follow-up or visit at that exact instant is rejected. One millisecond later is accepted.

## Web, mobile, and database safety

| Command | Result |
|---------|--------|
| Web vitest: `leads-url-filters.test.ts`, `lead-activity-timeline.test.tsx`, `lead-site-visits-panel.test.tsx` | 3 files, 19 tests, exit 0 |
| `pnpm --filter @propninja/mobile exec jest src/lib/__tests__/apiBaseUrl.test.ts --watchman=false` | 6 tests, exit 0 |
| `node scripts/assert-safe-database-target.test.mjs` | 21 tests passed, exit 0 |

The URL filter test checks that `review=missing-next-action` sends `missingNextAction=true` and does not also send a stage status.

## What was not a live database race

The completion handler locks the lead row and throws before it writes when validation fails. That order was reviewed in `leadService.updateFollowUp`. A second connection racing the same completion was not executed. Duplicate rejection of the same timestamp is covered by the decision test and the route mapping test, not by two concurrent database sessions.

Round-robin, duplicate 409, and first-contact SLA code were not edited. Their existing tests above passed. A rejected qualified create does not call `autoAssignLead` in the route test.

## Signed-in isolated web

API was restarted on `http://127.0.0.1:3012` and returned health 200. Web stayed on `http://127.0.0.1:3010`. Scheduler remained disabled by the existing start script. No phone numbers are included here.

- Admin: all leads 100, my leads 0, needs next action 9. The review URL returned 9 rows.
- Admin opened a qualified lead with no visit. Completing a follow-up at `2020-01-01T10:00` showed the server message and left the completed count at 0.
- Completing the same lead at `2099-06-01T10:00` saved, raised the completed count to 1, and added a follow-up history row. The overview next action and the panel agreed. The site-visit tab said 0 visits, matching the panel.
- The exception field was disabled and explained that a reason is not saved.
- Notes still require text before save. Timeline remained available.
- Manager signed in and the same review URL showed 8 rows after the one completion. That is organization-wide, not an empty personal list.
- Agent One signed in and the review URL showed 8 rows. The visible review rows in this dataset are assigned to Agent One. Opening another lead, `477bc682-fbe7-4596-a687-bae7accf6a6d`, showed "Lead not found."

The create dialog does not expose lead status, so the signed-in qualification rejection was not clicked through that dialog. The route test rejects a qualified create before assignment.

One screenshot was saved: `screenshots/phase3b-admin-follow-up-panel.png`. It is a web viewport, not a native phone capture. An earlier frame was cropped and was not kept.

Native Expo was not launched.
