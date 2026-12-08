# Phase 4 implementation report

Classification: **PHASE 4 CONDITIONALLY ACCEPTED — PHASE 5 READY**

## Scope

One sales workspace on the existing lead, call, follow-up, site-visit, target, notification, and escalation data. No new tables, columns, or migrations. Migrations 0074 and 0075 were not edited.

## API

`GET /api/dashboard/workspace`

Query: `scope` (`personal` or `team`), `q`, `reason`, `sort` (`priority`, `name`, `follow_up`), `page`, `pageSize`.

Agents receive 403 for `scope=team`. Managers use the existing reporting-line helper. Admins are limited to the active users in the single tenant, capped at 200. The response does not include another employee's compensation.

The queue keeps one reason per lead, in this order: escalation, overdue follow-up, unattended new lead, follow-up due today, qualified or negotiation lead missing a next action, site visit today, other new assigned lead. Follow-up completion, reschedule, notes, and status changes stay on the existing lead routes.

Eligible talk time uses the existing answered-call filter, including the 3-second minimum. Monthly call, completed site-visit, and won-lead booking counts use the same month window as the agent-targets screen. Monthly revenue achievement stays on TCF and incentives. Won estimated value is shown separately and is not an incentive formula.

## Web and mobile

- `/workspace` reuses the dashboard shell, cards, and lead, visit, performance, TCF, and incentive routes.
- The home dashboard links to the workspace and is otherwise unchanged.
- The Expo home screen loads the personal queue, opens the lead, and dials through the existing personal-SIM action. Offline mode does not invent a successful write.

## Verification

Isolated database `propninja_phase3c_migration_test` on `127.0.0.1:5434` as `propninja_test_runner`. Identity was checked before the workspace query. Agent, manager, and admin personal queries ran, and the admin team query returned a capped rollup.

Browser on `http://127.0.0.1:3018` against API port 3014, schedulers disabled:

- Agent workspace showed one unattended assigned lead and opened that lead.
- The existing manual call dialog still says a web entry is unverified. It was cancelled and not saved.
- Manager team view listed the reporting line with unattended and overdue counts only.
- The unattended filter kept that one lead.
- Light and dark mode both rendered. A 390px viewport stacked the KPI cards.
- No customer call was placed.

The Next.js dev overlay reported a hydration mismatch in the shared button during this session. The workspace data still loaded and the actions above completed.

## Tests

- Workspace queue order, dedupe, and agent team denial: 3 passed.
- `GET /api/dashboard/workspace` personal, team, agent denial, and unknown reason: 4 passed.
- Existing admin overview route: 4 passed.
- Dashboard path includes `/workspace`: 5 passed.
- API, web, and mobile `tsc --noEmit` passed.

Phase 3B and 3C suites were not rerun. This batch adds a read-only route and does not change follow-up enforcement or personal-SIM evidence rules.

## Not done

- Daily call, talk-time, follow-up, and site-visit target storage.
- Physical Android.
- Expo device launch.
- Windows standalone production copy.
- Production, staging, push, or merge.
- Phase 5.
