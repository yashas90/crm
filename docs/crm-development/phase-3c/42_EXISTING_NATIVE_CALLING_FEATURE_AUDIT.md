# Existing native calling feature audit

Source read on 8 December 2026 from branch `phase-3c-lead-escalation` at `df160294936455e9c57545d2cb431f4961bd3cc0`. No runtime call was made. Classifications of behavior on a handset are runtime unverified even where the source is present.

Stack, from `apps/mobile/package.json` and `app.config.ts`: Expo `~53.0.11`, React Native `0.79.6`, React `19.0.0`, Hermes, new architecture off, package `com.propninja.crm`, version `1.0.31`, Android `versionCode` 32. EAS scripts exist (`eas:build:android`, `android:prebuild`). The custom Kotlin module is written at prebuild by `plugins/withCallLogModule.js`. Expo Go does not load that module.

| Capability | Class | Where |
| --- | --- | --- |
| Open the system dialer for a lead number | Already implemented | `dialPhoneNumber` uses `Linking.openURL("tel:...")`. Masked numbers are refused |
| `ACTION_DIAL` package visibility | Already implemented | `plugins/withAndroidDialerQueries.js` |
| `ACTION_CALL` / `CALL_PHONE` | Missing | Not declared. The dialer path does not place the call itself |
| Default-dialer role | Missing | Not requested. Not required for the current `tel:` path |
| `READ_CALL_LOG` manifest and runtime prompt | Already implemented | `withCallLogModule.js`, `requestCallLogPermission` |
| `READ_PHONE_STATE`, `READ_PHONE_NUMBERS`, `CALL_PHONE` | Missing | Not in `app.config.ts` permissions |
| Last outgoing duration for a number after a timestamp | Already implemented | `CallLogModule.getLastCallDuration`. Returns seconds or null. Does not return the call-log id, type, or phone account |
| Type filter | Partially implemented | The duration query skips `MISSED_TYPE` and `REJECTED_TYPE` and otherwise accepts the newest number match, including `UNKNOWN` |
| Talk-time classification | Already implemented, and it conflicts with the new rule | `classifyNativeTalk`: null becomes `no_answer` and duration 0. A found 0 becomes `no_answer`. A positive value becomes `answered` only when `hasMeasurableTalk` passes (default 3 seconds) |
| Automatic operational log | Already implemented | `useAutoDialerCallLog` posts `source: "mobile-auto"` after the app returns. Client computes `started_at` as end minus talk seconds |
| Manual log | Already implemented | `POST /api/calls/log` accepts `mobile-manual`, `web-manual`, and `mobile-dialpad`. `callService.logCall` inserts `call_records` |
| Server proof of the handset call | Missing | The API trusts the authenticated client's outcome and duration. It checks lead edit rights when `lead_id` is present. It does not store a call-log id or an episode id |
| `call_records` | Already implemented | Organization, user, optional lead, number, direction, status, source, start, end, duration, disposition, outcome, notes. No device evidence columns |
| Bulk device call-log sync | Already implemented | `callLogSync.ts` reads up to 14 days and posts every returned row to `POST /api/locations/call-logs/bulk`. It is not limited to CRM numbers |
| `agent_call_logs` | Already implemented | Separate from `call_records`. Used by location/calling-data retention, not by the escalation design |
| Offline queue for `POST /api/calls/log` | Runtime unverified | Not established by this audit as a durable call-session queue |
| Disposition after auto-log | Partially implemented | Auto-log writes outcome from duration. A later lead-status sheet is notes and stage. `confirmLog` is a no-op |
| Incoming, outgoing, missed in the native reader | Partially implemented | `getRecentCalls` maps `INCOMING`, `OUTGOING`, `MISSED`, `REJECTED`, and `UNKNOWN`. The auto-log path does not use that method |
| Dual SIM selection | Missing | No `TelecomManager`, `PhoneAccountHandle`, or `SubscriptionManager` |
| iOS call log | Platform restricted | `getOsCallLogPermissionStatus` returns `UNAVAILABLE` when the module is absent. `tel:` can still open the Phone app |
| TCF, incentives, daily and monthly metrics | Already implemented elsewhere | They read operational call classification. This audit did not change them. D-3C-11 still says the verified store stays separate |
| Escalation timer | Missing | No writer stops a 30-minute timer. Phase 3C.2 is not started |

`hasCallLogPermission` returns true on iOS and when the native module is missing. That must not be read as permission granted.

The duration scan is capped at 80 rows and matches the last 10 digits. Two calls to the same number inside the window can attach the newer row to the older session. The server does not see the call-log id, so it cannot reject that collision.
