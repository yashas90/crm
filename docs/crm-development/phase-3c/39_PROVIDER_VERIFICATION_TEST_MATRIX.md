# Provider verification matrix and call protocols

Sources, retrieved 2026-12-08: Connect Two Numbers, StatusCallback, Call Details v1, Authentication, Webhooks, Trial Account, Testing Guide. No capability below is treated as observed. "Documented request" means the page describes it. It is not a call this phase made.

| # | Capability | Documented request and response | Sandbox test | Pass | Fail | Schema |
|---|------------|----------------------------------|--------------|------|------|--------|
| 1 | Account authentication | Basic auth. HTTP 200 on a GET. 401 invalid | GET calls with `limit=1`, no POST | 200 from the account region | 401, 403, 404 | Account SID column stays required |
| 2 | Outbound connect | v1 form POST `Calls/connect`, From, To, CallerId. HTTP 200 means queued | V01 | 200 and a Sid, or a documented 4xx with no Sid | Silent switch to the v2 flow sample | Session stays `authorized` until a Sid is stored |
| 3 | Call SID | `Call.Sid` | V01 | Non-empty Sid | Body without Sid after HTTP 200 | Unique `(provider, account, sid)` stays |
| 4 | Executive leg | Leg 1 is From | V01, V02 | V02 leaves the customer leg unattempted if the executive does not answer | Leg 1 cannot be told from leg 2 | Do not treat leg 1 as contact |
| 5 | Customer leg | `Leg2Status` is To | V01, V03 | Leg 2 changes only after the executive answers | Only an overall status is returned | `customer_leg_status` stays |
| 6 | Customer answered | Not overall `completed` | V01 | Leg 2 `completed` and `AnsweredBy` human, or the page's absent value is explained by the read | Overall `completed` only | `answered` insert stays blocked until this passes |
| 7 | Customer no answer | Leg status `no-answer` means the called party did not answer. Overall `no-answer` also covers `TimeOut` on both legs | V03 | Leg 2 `no-answer` | Only overall `no-answer` | `no_answer` allowed only for leg 2 |
| 8 | Customer busy | Connect page: overall `busy` means the To number. Leg status `busy` exists | V04 | Leg 2 `busy` | Busy cannot be produced or is not on leg 2 | `busy` stays restricted to that leg |
| 9 | Customer rejected | No status named rejected. `canceled` is undefined | V05 | A documented leg value that means an explicit rejection | No such value | Do not add an outcome |
| 10 | Technical failure | `failed`, HTTP 400, 401, 409, 429, 500 | V06 | 400 or leg `failed`, no evidence row | A failure status stops a timer | `technical_failure` stays ineligible |
| 11 | Leg not attempted | StatusCallback: leg `null` means not attempted | V02 | Leg 2 null or equivalent | Null is reported as `no-answer` | Null stays ineligible |
| 12 | Machine or voicemail | `AnsweredBy` machine means voicemail or IVR. AMD is the From leg only | V08 | Leg 2 machine or not-sure is visible and is not marked eligible | AMD on leg 1 is treated as the customer | No voicemail outcome |
| 13 | Authenticated retrieval | GET `.../Calls/{call_sid}?details=true` | V10 | Leg1Status and Leg2Status for the Sid from V01 | GET omits leg 2 | Evidence source stays `authenticated_provider_retrieval` |
| 14 | CustomField round-trip | Request field, max 128, echoed to StatusCallback | V09 | The same UUID on the authenticated GET | Echo only on the callback, or absent | No automatic Sid bind until this passes |
| 15 | Other correlation id | Not documented | V09 | None expected | A second undocumented id is not adopted | Do not add a column for it |
| 16 | Idempotency | Not documented | V16 | Timeout does not offer a replay key | A header appears and is still unused until reviewed | `unknown` stays |
| 17 | Callback authentication | Voice pages: HTTPS and an unpublished IP list. HMAC is not on the voice callback page | V11 | No signature header, or a header the voice page does not define | A forged body is accepted as evidence | Callback remains untrusted |
| 18 | Callback retry | Webhooks page: up to 2 retries when the response is not 2xx. Acknowledge in 15 seconds | V11 | Non-2xx is followed by a retry. This test is mockable with a captured body | Retry count is treated as a new call | Fingerprint uniqueness stays |
| 19 | Duplicates | Same page tells integrators to dedupe on CallSid | V12 | Second identical body does not change receipt | Second body moves `contact_receipt_at` | Unique fingerprint stays |
| 20 | Ordering | Not guaranteed | V13 | A late nonterminal body does not override the GET | Inbox order becomes the outcome | GET wins |
| 21 | Lost response recovery | Bulk filters are Sid, date, From, To, status. Not CustomField | V14, V15 | Harness leaves `unknown` and does not attach a search hit | A unique From/To hit is attached | No auto-fill of `provider_call_sid` |
| 22 | Timeout | Not given as a client timeout. HTTP 200 is queued | V16 | Client timeout without a parsed Sid becomes `unknown` and is not redialed | Automatic second POST | `unknown_at` stays |
| 23 | Reconciliation | StatusCallback page says to use Call Details when webhooks fail | V17 | A failed GET is retried later and does not invent a leg | A missing GET is treated as no-answer | No evidence on retrieval failure |
| 24 | Rate limit | Connect page: HTTP 429 at 20 calls per minute. Trial page: reduced, number unpublished | Count attempts | Stop before 429 | 429 is retried into another dial | Budget of 12 is local, not the provider limit |
| 25 | India compliance | Trial: whitelist OTP, one ExoPhone, no custom caller ID, DLT registration unavailable. Not a legal opinion | Account screen | Restrictions recorded | Production caller ID or an unlisted number is used | No compliance column is added |

## Protocols

Maximum consumption is 12 connect attempts, including reserves. V09, V10, V11, V12, and V13 reuse V01 when one live call produces the Sid. V07 is not a separate call when V02 shows the customer leg was not attempted. V14, V16, V17, and V18 are mock-only. Do not run any of these until `40_PHASE_3C_1V_EXECUTION_APPROVAL_CHECKLIST.md` is approved.

| Id | Real call | Actor | Expected evidence | Normalized result | Eligible | On failure |
|----|-----------|-------|-------------------|-------------------|----------|------------|
| V01 | 1 | Executive answers, customer answers | Sid, leg 2 completed, answerer if present, session UUID if returned | `answered` only if the answerer rule passes | Only then | Leave pending. Do not redial |
| V02 | 1 | Executive does not answer | Leg 2 null or not attempted | None | No | If leg 2 was dialed anyway, record that V07 is not covered |
| V03 | 1 | Executive answers, customer lets it ring | Leg 2 `no-answer` | `no_answer` | Yes, if it is leg 2 | Overall status alone is a fail |
| V04 | 1 | Customer line busy | Leg 2 `busy` | `busy` | Yes, if it is leg 2 | If it cannot be produced, leave unverified. Do not map another status |
| V05 | 1 | Customer rejects | Whatever leg status arrives | None unless a documented rejection value appears | No by default | Do not invent `rejected` |
| V06 | 1 slot | Invalid destination | HTTP 400 or leg `failed` | None | No | A connected call to a real stranger stops the run |
| V08 | 1 | Customer voicemail, if the trial can reach one | Leg 2 machine or not-sure | None | No | AMD on the executive leg is not voicemail |
| V09 | Uses V01 | None beyond V01 | Authenticated body contains the session UUID | Correlation only | No extra eligibility | If absent, automatic recovery stays forbidden |
| V10 | Uses V01 | None | GET details shows leg 2 | As V01 | As V01 | Callback-only leg status fails |
| V11 | Uses V01, plus a forged POST to the harness | None | Forged body stored and ignored. No voice HMAC required | Unchanged | Unchanged | If the forged body sets eligibility, stop |
| V12 | Mock of the V01 body | None | Second insert does not move the authenticated receipt | Unchanged | Unchanged | Fail if the clock changes |
| V13 | Mock, delayed nonterminal body | None | GET outcome stands | Unchanged | Unchanged | Fail if the late body wins |
| V14 | Mock. No live drop | None | `unknown`, no Sid, no second POST | None | No | Fail if a search hit is attached |
| V15 | 2 | Two overlapping calls, same numbers, different session UUIDs | Two Sids | None until each GET shows its own UUID | No | Fail if either Sid is attached by From/To/time |
| V16 | Mock timeout | None | `unknown`, one attempt counted, no retry | None | No | Fail on a second POST |
| V17 | Mock, GET 500 then a later GET | None | No evidence until the later qualifying GET. Receipt is that later GET | As the later GET | Only then | Fail if the error becomes `no_answer` |
| V18 | Mock clocks | None | Callback inserted before a deadline. Qualifying GET stored after it | Late relative to the GET time | The callback does not make it timely | Fail if receipt equals the callback time |

V15 is the only extra live pair. It is skipped if V09 already failed, because there is then no correlation value to compare, and the two calls would only repeat the prohibition on search attachment. Skipping V15 still consumes zero calls and leaves automatic recovery forbidden.
