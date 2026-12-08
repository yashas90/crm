# Phase 5 implementation report

**Classification:** PHASE 5 COMPLETE — SIMPLIFIED DEVELOPERS & PROJECTS — READY FOR PHASE 6

**Branch:** `phase-5-projects-developers`  
**Baseline:** `e2d9a0871cb763986ad719cf1f3ec6ca0f980c0f`  
**Implementation commit:** `cf9a3a02a2ad6cacdda1a27e53f2701df4ae797c`  
**Schema change:** none. Migration `0076` and earlier files were not edited.

## What shipped

Developer identity stays `projects.builder_name`. A developer with several projects is several rows that share that name. There is no developer table and no automatic merge or rename of existing rows.

Web Manage Projects still lists projects and now shows developer, project name, availability, and the existing actions. Search matches developer or project name. A developer filter and a group-by-developer view are on the page. Add and edit use a short form: developer (including a new name) and project name. The form sends `projectType: "residential"`, the same default the previous form used, because `project_type` is required and has no database default. Status and availability keep the existing defaults unless availability is changed on the form. The previous wizard remains at `?advanced=1` or `?step=`.

`GET /api/projects/developers` and `PATCH /api/projects/developers` list and rename a developer. A rename updates `builder_name` only and returns 409 when the target name already belongs to another developer. Agents can view projects and developers. Create, edit, and rename stay admin or manager.

Mobile project selection still stores the project id and name. The project list shows `Developer · Name` and accepts the existing project search. Site-visit sheets still display `project.name`.

## Database

Isolated cluster `127.0.0.1:5434`. Database `propninja_phase5_test`, created for this phase and owned by `propninja_test_runner`. Live check: `current_user=propninja_test_runner`, `current_database=propninja_phase5_test`, `rolsuper=false`. Existing migrations applied: 77 journal rows, through `0076`. Synthetic seed loaded. PostgreSQL was left running. Isolated API `3012` and web `3010` were stopped after the browser check.

## Tests

- API: `developerNames`, `leadProjectName`, `transactionClosures`, `projectUnits.booking` — 16 passed. Token-blocklist queries logged a connection failure because unit tests pointed `DATABASE_URL` at a closed port. Assertions passed.
- Web: `dashboard-paths`, `tcf-form` — 9 passed.
- Mobile: `projectSelection`, `use-site-visits` — 4 passed.
- `tsc --noEmit` passed for API, web, and mobile.
- Biome on the touched files: 4 existing warnings, no errors.
- Browser on `127.0.0.1:3010` against the phase 5 API: admin filtered by developer, grouped the list, searched, created a developer with a project, edited the project name, saw the duplicate-name error, and opened the developer list. Agent One saw the project list and could not add a project or edit a developer name.

## Carried release blockers

- Windows standalone symlink `EPERM`.
- Physical Android validation.
- Phase 7 confirmed-booking achievement remains deferred.
- Phase 9 financial formulas are not implemented. Phase 2 D-FIN-01 and D-FIN-03 stay open.

## Not done

No push, merge, deploy, marketplace connection, or Phase 6 work.
