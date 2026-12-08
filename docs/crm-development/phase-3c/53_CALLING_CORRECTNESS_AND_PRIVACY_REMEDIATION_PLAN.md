# Calling correctness and privacy remediation

No source change in this phase.

| Current | Behavior | Proposed | Tests | Migration |
|---------|----------|----------|-------|-----------|
| `phoneActions.dialPhoneNumber` | `tel:` after the user taps. Refuses a masked number | Keep. Launch only after the server session commits | Dial does not insert `call_records` | None |
| `CallLogModule.getLastCallDuration` | Returns a number or null. Skips missed and rejected. Can match any other type, including incoming | Return `_ID`, number, type, date, duration, and phone account. Evidence path keeps `OUTGOING` only | Incoming and unknown type rejected | None until the app ships |
| `classifyNativeTalk(null)` | Outcome `no_answer`, duration 0, and `useAutoDialerCallLog` posts it | Missing permission, missing module, read error, and no row stay unverified. No `no_answer` and no duration | Null does not call `POST /api/calls/log` | None |
| `classifyNativeTalk(0)` | `no_answer` with talk-only true | An outgoing row with duration 0 is stored as unspecified. It is not no-answer and it does not stop the timer | Zero row does not set escalation contact | Evidence table |
| `POST /api/calls/log` and `callService.logCall` | Client outcome becomes `call_records`. Status check is `completed`, `missed`, `rejected`, `failed`. Outcomes include `answered`, `no_answer`, `busy`, `left_voicemail` | Manual disposition still uses this route and stays Level 0. It must carry the session id when one exists so a second row is not inserted. It does not stop the timer | Two submits, one row | Nullable `call_attempt_session_id` |
| `syncOsCallLogMetadata` | Uploads every recent device row to `POST /api/locations/call-logs/bulk` | The route persists nothing and ignores any client version. The response still lets the current cursor advance. The new app stops sending the dump | A forged version and a personal number leave `agent_call_logs` unchanged | None |
| `agent_call_logs` | `user_id` cascades on user delete. `purgeExpiredTracking` deletes by age. No lead id | Not the escalation store. New evidence does not go here | Reports that read it stay on old rows only | None |
| `hasCallLogPermission` when the module is missing | Returns true so login is not blocked | Keep login unblocked. Evidence status is unavailable, not granted | Expo Go and iOS show unverified | None |

`call_records` has no status for unknown. The candidate does not add one. A zero-duration or missing read does not insert `call_records`. A later manual disposition inserts one Level 0 row with an existing outcome. A positive-duration match inserts one row through the existing mapper: duration of at least `MIN_TALK_SECONDS` (3) can be `completed` / `answered`; 1 or 2 seconds stays a non-conversation under `answeredCallFilter` and still counts as a positive device duration for the timer. That split does not change the 3-second formula.

The null classification, outgoing-only read, and bulk discard do not need migration 0074. They are batch 3C.1R in `65_PHASE_3C_IMPLEMENTATION_BATCH_PLAN.md`. Files: `callOutcomeFromTalk.ts`, `useAutoDialerCallLog.ts`, `callLogNative.ts`, `plugins/withCallLogModule.js`, `callLogSync.ts`, and `locationRoutes.ts`. Ordinary `POST /api/calls/log` stays. Reports that read new `agent_call_logs` rows will stop growing. Formulas stay. Historical rows need a separate retention decision. Escalation cannot be turned on until the discard is verified. Old apps still transmit until they are replaced.
