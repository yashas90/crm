# Phase 3B requirements completeness

Date: 2026-12-08. Branch: `phase-3b-follow-up-management`.

This report records the requirements that were still open after `5646b09`. It does not replace `15_FINAL_SCHEMA_APPROVAL_CANDIDATE.md` or `16_ASSIGNMENT_EPISODE_ARCHITECTURE.md`.

| Requirement | Result |
|-------------|--------|
| Qualified and negotiation enforcement | Both statuses require a future follow-up, an eligible visit, or a valid exception on entry and on follow-up completion |
| Exception create, reuse, and overlap | One unresolved row. A still-valid row is reused by the review query. A second insert returns `EXCEPTION_ALREADY_ACTIVE` |
| Duration and reason | Default 48. Integer 1–168. Blank reason rejected. Server validation is authoritative |
| Expiry, replacement, and history | Expired rows close as `expired` after the lead lock, using `clock_timestamp()`. Closed rows stay |
| Resolution | Reassignment, follow-up, visit, status exit, and soft delete close the row. Human rows store `resolved_by`. System rows store a null actor id |
| API envelope | `EXCEPTION_ALREADY_ACTIVE` is `422` `{ ok: false, error: { code, message } }` |
| Rollback | A thrown validation or insert error rolls back the lead, episode, exception, history, and round-robin cursor |
| Web | Reason, duration, current exception, remaining hours, resolution actor, expired or closed state, loading and error text, pending buttons |
| Mobile | Reason, whole-hour duration, current exception, expiry, and history text. Shared API types. No separate policy engine. Native runtime was not launched |
| Ownership writers | Assignment, patch, history-less assign, import, release, calling-data, user delete, detach, portal, Meta, WhatsApp create, and allocation go through the episode helper |
| Mixed-version cutover | Drain old ownership writers, apply migration 0073, then deploy the episode-aware API before enabling exceptions. Not executed |

Phase 3C was not started.
