# 04 — Runtime Workflow Test Matrix

Environment: API `:3011` + `propninja_phase1c_test` + seeded fixtures. External providers: **not called**.

| ID | Feature area | Action | Expected | Actual | Status |
|----|--------------|--------|----------|--------|--------|
| AUTH-R1 | Login | admin credentials | 200 + token | Pass | VERIFIED WORKING |
| AUTH-R2 | Login | wrong password | 401 | Pass | VERIFIED WORKING |
| AUTH-R3 | Locations | unauth GET `/api/locations/live` | 401 | Pass | VERIFIED WORKING |
| AUTH-R4 | Calling | unauth GET `/api/admin/calling-overview` | 401 | Pass | VERIFIED WORKING |
| AUTH-R5 | Locations | admin live | 200 | Pass | VERIFIED WORKING |
| AUTH-R6 | Locations | agent live | 403 | Pass | VERIFIED WORKING |
| AUTH-R7 | Locations | manager live | 403 | Pass | VERIFIED WORKING |
| AUTH-R8 | Calling | agent calling-overview | 403 | Pass | VERIFIED WORKING |
| LEAD-R1 | Create lead | POST synthetic | 201/ok | Pass | VERIFIED WORKING |
| LEAD-R2 | Duplicate phone | POST same phone | 409 | Pass | VERIFIED WORKING |
| LEAD-R3 | Patch lead | PATCH contacted | ok | Pass (status field omitted in JSON shape) | PARTIALLY IMPLEMENTED evidence |
| LEAD-R4 | Notes | POST notes/activities | endpoint | **404** | VERIFIED BROKEN / alternate path |
| LEAD-R5 | List leads | GET page | items | Pass | VERIFIED WORKING |
| PROJ-R1 | Projects | list | items=5 | Pass | VERIFIED WORKING |
| SV-R1 | Site visits | list | ok | Pass | VERIFIED WORKING |
| CALL-R1 | Calling overview | admin | ok | Pass | VERIFIED WORKING |
| CALL-R2 | Calls report | admin range | ok | Pass | VERIFIED WORKING |
| REP-R1 | Reports overview | admin | ok | Pass | VERIFIED WORKING |
| USER-R1 | Users list | admin | 5 | Pass | VERIFIED WORKING |

Web middleware path unit tests (Phase 1B) remain green; full browser E2E not re-run in 1C (Playwright infra present in CI workflow only).
