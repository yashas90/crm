# Contact-event provenance and episode binding

This audit of `call_records` still stands. D-3C-08 does not reclassify those rows. The replacement channel is `24_HYBRID_CALLING_ARCHITECTURE.md`. A delayed provider event stays on the session's episode and must not follow the lead onto a later episode.

## Writers of `call_records`

The production insert path is one function.

| Item | Evidence |
|------|----------|
| Route | `POST /api/calls/log` in `apps/api/src/routes/calls.ts` |
| Auth | `authUser` from the existing session middleware. `userId` stored is `authUser.id`, not a body field |
| Lead scope | If `lead_id` is present, `canEditLead` must pass or the route returns 404. Phone stored is the lead's phone when the lead has one |
| Service | `callService.logCall` in `apps/api/src/services/callService.ts` |
| Insert | `db.insert(callRecords)`. `created_at` is the column default `now()`, which is transaction-start time |
| Other inserts | `packages/db/src/seed.ts` and `packages/db/src/backfillRahulVermani.ts`. Neither is a live call |
| Device log table | `agent_call_logs` is inserted from `apps/api/src/routes/locationRoutes.ts`. It does not write `call_records` and has no `lead_id` |

There is no provider callback, no Exotel writer, and no second CRM call insert.

## What the client controls

`POST /api/calls/log` requires `outcome` (`answered`, `no_answer`, `busy`, `left_voicemail`) and a duration. Optional client fields: `direction`, `status`, `started_at`, `ended_at`, `disposition`, `notes`, `source`.

`normalizeLoggedCall` in `apps/api/src/lib/callOutcomes.ts` ignores the client `status`. It maps:

| Client outcome | Stored `call_records.status` | Stored disposition |
|----------------|------------------------------|--------------------|
| `answered` with measurable talk | `completed` | `answered` |
| `answered` without measurable talk | `missed` | `no_answer` |
| `no_answer` | `missed` | `no_answer` |
| `busy` | `completed` | `busy` |
| `left_voicemail` | `completed` | `left_voicemail` |

The database also allows status `rejected` and `failed`. This route never writes them. `rejected` and `failed` are not live outcomes.

`started_at` and `ended_at` are client instants when supplied. Otherwise the route uses the API process clock (`new Date()`), which is not `clock_timestamp()` and is not bound to an episode.

Default `source` is `web-manual` when a lead id is present, otherwise `mobile-dialpad`.

## Callers

| Caller | Source sent | What it proves |
|--------|-------------|----------------|
| `apps/web/src/components/leads/log-call-dialog.tsx` | Manual save | A person typed an outcome. Ineligible |
| `apps/mobile/src/screens/DialPadScreen.tsx` | `mobile-dialpad` | A dialer screen submitted a log. Ineligible |
| `apps/mobile/src/screens/LeadCreateScreen.tsx` | `mobile-dialpad` | Same |
| `apps/mobile/src/hooks/useAutoDialerCallLog.ts` | `mobile-auto` | The app returned from the dialer and then POSTed an outcome |

`mobile-auto` reads Android `CallLog` through `getOutgoingCallTalkSeconds` in `apps/mobile/src/lib/callLogNative.ts`. That read stays on the device. The API receives duration and outcome only.

`classifyNativeTalk(null)` in `apps/mobile/src/lib/callOutcomeFromTalk.ts` returns `no_answer`. `null` means permission denied, no matching outgoing row, a non-Android build, or a missing native module. The hook still calls `submitCallLog`. A dialer open that produces no OS row is stored as `no_answer`. That is not evidence of an attempt.

The table has no unique business key. Report SQL in `apps/api/src/lib/callTalkTime.ts` hides a second row within two seconds. The insert itself accepts duplicates.

## Lifecycle versus stored status

| Real step | Stored? |
|-----------|---------|
| Button tap / dialer open | Not a row, unless the client later POSTs one |
| Ringing | Not a status |
| Connected talk | Only if the client sends `answered` and a duration the server does not measure |
| Customer reject, busy, no answer | Only if the client sends `no_answer` or `busy` |
| Technical failure | No live status. `failed` is unused by the route |
| Manual disposition | `web-manual` and any client outcome |
| Delayed sync | Client `started_at` can be anything. `created_at` is insert time only |

`created_at` proves the HTTP request was inserted. It does not prove a call.

## Eligibility of actual values

| Stored value | Eligible to stop a timer |
|--------------|--------------------------|
| `source = web-manual` | No. Manual |
| `source = mobile-manual` | No. The route accepts it. No writer in `apps/` currently sends it. Still unverified |
| `source = mobile-dialpad` | No |
| `source = mobile-auto` with any outcome | No. The OS read is not sent, and a missing OS row becomes `no_answer` |
| `direction = incoming` | No, even if a client sends it |
| `status = failed` or `rejected` | Not produced. Would be a technical or unused status. No |
| `outcome = answered` | No, under the current writer |
| `outcome = no_answer` or `busy` | No. The approved rule requires proof of an attempt. This API does not have that proof |
| `agent_call_logs` | No. No lead, no episode |
| Notes, status changes, WhatsApp, email | No |

No current row may be back-classified as verified.

## Binding options

Option A. No server-issued call session exists. Nothing in `call_records` binds lead, actor, and episode at dial time.

Option B. Adding `assignment_episode_id` onto `call_records` at insert time would copy the lead's current episode when the POST arrives. The approved A to B to A case forbids that. A late insert would stamp E3 on a call that started in E1.

Option C. A server-issued attempt session, created when the assignee starts an outbound dial, after the lead lock, copying the episode UUID at that moment. The session id is what a later completion must present. Issuing the session does not stop the timer. Completion must not trust a client outcome.

Option C is the smallest structure that can protect E1 from E3. It is not sufficient by itself. The server still has no attestable call result to write into the session. Android `CallLog` evidence never leaves the phone, and a missing read is already treated as `no_answer`.

## A to B to A

1. A holds E1. The server would issue session S bound to E1.
2. Reassignment creates E2, then E3.
3. A late POST that only names the lead and actor A must not stop E3.
4. A late POST that presents S can be tied to E1 only. It still cannot be marked verified, because the POST body is not proof of the call.

## Blocker

No existing source satisfies D-3C-02. Treating `POST /api/calls/log` as verified would weaken that decision. The minimum remediation is a later evidence channel the server can check, such as a device attestation of an outgoing call-log row, bound to session S. That channel is not in the repository. Until it exists, attempt sessions may be issued and must remain unverified, and no escalation timer may be stopped by a call row.

This is a technical integrity blocker, not a production-only deferral.
