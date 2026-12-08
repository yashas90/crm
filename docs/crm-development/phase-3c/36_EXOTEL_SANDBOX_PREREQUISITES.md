# Exotel test prerequisites

Retrieved 2026-12-08. No account was created and no credential is recorded here.

## Sandbox

[Testing Guide](https://developer.exotel.com/docs/getting-started/testing-guide) says Exotel does not have a separate sandbox. It lists production bases `api.exotel.com` (Singapore) and `api.in.exotel.com` (India) and says testing uses a trial or production account on those APIs.

[Trial Account](https://developer.exotel.com/docs/getting-started/trial-account) says a new account starts with a 7-day trial, complimentary credits of an unpublished amount, one trial ExoPhone, outbound calls only to whitelisted numbers, and at most 10 whitelist entries verified by OTP. Custom caller ID is not available. Call recording is available and must be left off. The page says trial configuration carries over on upgrade. That is a reason to use a dedicated trial account and not a production tenant.

[API FAQs](https://developer.exotel.com/docs/faqs/api-faqs) mentions "sandbox numbers" for some scenarios and does not describe a sandbox environment. Treat that phrase as unverified until the trial dashboard shows such numbers.

The Connect page documents HTTP 429 at 20 calls per minute. The trial page says rate limits are reduced and does not give the number.

There is no isolated voice sandbox that can prove customer-leg behavior without a real call on Exotel's production API. A controlled trial is the minimum arrangement, and it needs its own authorization. It is not approved by this document.

## Checklist before any call

- A new Exotel trial used only for this verification, not the production CRM account.
- API key, token, and account SID stored outside Git and outside the Cursor conversation.
- Region taken from that account. Do not guess Mumbai versus Singapore.
- Two or more participant mobiles whitelisted with OTP. Maximum 10.
- Those people have agreed to receive the test calls.
- Caller ID is the trial ExoPhone only.
- Callback URL is an address that is not a production CRM webhook. The harness may omit the callback and poll the authenticated GET when the scenario does not need V11.
- No production database URL, no production customer row, and no production Meta or WhatsApp credential.
- `Record` is false. No transcription.
- The harness stops at 12 connect attempts.
- Currency budget is whatever trial credit the dashboard shows. The docs do not state a rupee amount. Do not buy credits for this protocol.
- A named approver authorizes execution and, afterward, token rotation and trial closure.

The testing guide's sample call is a v2 JSON connect into a flow URL. This protocol uses the v1 form `POST /v1/Accounts/{account_sid}/Calls/connect` from the Connect Two Numbers page. If the trial rejects that URL, record the status and stop. Do not switch products silently.

Capability verification does not need Railway. A standalone harness on a workstation is enough. Railway staging is a later, separate choice and is not part of this authorization.
