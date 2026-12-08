# Exotel capability and provenance review

Retrieved 2026-12-08 from Exotel's developer documentation. No account was connected. No API call was made. No telephone call was placed. Statements below are limited to those pages. Anything those pages do not say is unverified.

## Sources

| Page | URL |
|------|-----|
| Connect Two Numbers | https://developer.exotel.com/docs/voice-v3/api-reference/connect-two-numbers |
| StatusCallback | https://developer.exotel.com/docs/voice-v1/api-reference/status-callback |
| Call Details v1 | https://developer.exotel.com/docs/voice-v1/api-reference/call-details |
| Webhooks | https://developer.exotel.com/docs/references/webhooks |
| Authentication | https://developer.exotel.com/docs/references/authentication |
| Call Details v2 | https://developer.exotel.com/docs/voice-api/api-reference/call-details |
| Call Details CCM v3 | https://developer.exotel.com/docs/voice-v3/api-reference/call-details |

The v3 Connect page says to call `POST /v1/Accounts/{account_sid}/Calls/connect`. It says Exotel calls `From` first, and after that leg answers it dials `To`. `Call.Details.Leg1Status` is the `From` leg. `Call.Details.Leg2Status` is the `To` leg. `Call.Sid` is the call identifier. `CustomField` is optional, at most 128 characters, and is described as passed through to `StatusCallback`. HTTP 200 means the call was queued. Documented overall statuses include `queued`, `in-progress`, `completed`, `failed`, `busy` ("`To` number was busy"), and `no-answer` ("not answered within `TimeOut`"). `TimeOut` is documented as applying to both legs. HTTP 400, 401, 429, and 500 are documented. Device errors `1012` and `10706` are HTTP 409.

The StatusCallback page says delivery may be delayed or fail, and names the Call Details API as the fallback. Terminal `Status` values listed there are `completed`, `failed`, `busy`, and `no-answer`. Leg statuses are `completed`, `busy`, `failed`, `no-answer`, `canceled`, and `null`. The page says `null` means the leg was not attempted. `AnsweredBy` `Machine` means voicemail or IVR. `NotSure` means the provider could not determine the answerer. AMD is documented as running on the first (`From`) leg only, so it does not classify the customer.

The voice authentication page tells integrators to use HTTPS, restrict sources to Exotel IP ranges, and ask Exotel support for the current IP list. It says to dedupe on `CallSid`. It does not document an HMAC header for voice StatusCallback. `X-Exotel-Signature` appears on the WhatsApp receive-message page and in an account-lifecycle guide. Those pages are not the voice callback contract. Voice signature support is unverified.

Call Details v1 documents `GET /v1/Accounts/{account_sid}/Calls/{call_sid}?details=true` with HTTP Basic auth. The sample returns `Leg1Status`, `Leg2Status`, and leg ids. The sample legs do not include a per-leg `Status` or `AnsweredBy`. Bulk filters include `From`, `To`, and `DateCreated`. The documented filters do not include `CustomField`. The v1 sample response does not show `CustomField`. v2 and CCM v3 samples do show `custom_field`. Whether a v1 connect call is readable there with the same field is unverified.

No page documents an idempotency key on `POST .../Calls/connect`. No page documents a status named rejected. No page documents iOS, Android, or browser SDK requirements for this server API. No page on the list states TRAI, DLT, or consent rules. `CallType=trans` is documented as a transactional flag only.

## Capability matrix

| Capability | Result |
|------------|--------|
| Server click-to-call that dials the executive first and the customer second | Documented on the Connect page |
| `Call.Sid` | Documented |
| Separate leg statuses, with leg 2 meaning `To` | Documented as `Leg2Status` / the second callback leg |
| Customer leg not attempted | Documented as leg status `null` |
| Customer busy | Documented as overall `busy` meaning the `To` number, and as leg status `busy` |
| Customer no-answer as a distinct leg status | Documented as leg status `no-answer` ("called party did not answer"). Overall `no-answer` is not sufficient, because `TimeOut` covers both legs |
| Customer answered | Not the overall `completed` status. Requires leg 2 `completed`. `AnsweredBy` `Human` versus `Machine` is documented on callback legs. The v1 details sample does not show `AnsweredBy` per leg |
| Customer rejection | No documented status. `canceled` is not defined as a customer rejection |
| Technical failure | Leg or call status `failed`, HTTP 4xx/5xx, and device 409s are documented. They are not contact |
| Callback authentication | HTTPS and an IP list held by Exotel support. HMAC for voice is not documented |
| Authenticated retrieval | Documented for a known `Call.Sid` |
| Duplicate callbacks | Documented as retries: webhook page says up to 2 retries when the response is not 2xx. Dedupe is the integrator's job |
| Out-of-order, delayed, or missing callbacks | Delay and loss are documented. Order guarantees are not |
| Provider idempotency of call creation | Not documented |
| Lost HTTP response reconciliation by session id | Not documented. Bulk search by `From`, `To`, and `DateCreated` is documented and is not unique |
| Web, Android, iOS app compatibility | Not documented. The API is a server HTTP call to phone numbers |
| Indian numbering | E.164 is required for `To`. `From` may be E.164 or SIP. Caller ID is an ExoPhone |
| Privacy and telecom compliance | Not established by these pages |

`completed` does not prove the customer answered. The executive answering leg 1 does not prove leg 2 was dialed. A leg status of `null` means it was not attempted.

Sandbox verification, phase 3C.1V, has to confirm before any schema is approved: voice callbacks have no usable signature; `GET` details returns `Leg2Status` values `no-answer`, `busy`, `failed`, and `null`; a v1 connect `CustomField` is visible on an authenticated read; bulk search behavior when the connect response is lost; and that no hidden status means customer rejection.
