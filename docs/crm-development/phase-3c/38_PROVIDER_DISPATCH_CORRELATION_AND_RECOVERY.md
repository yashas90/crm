# Dispatch correlation and recovery

A lost connect response must not be repaired by searching `From`, `To`, and `DateCreated`. Two calls with the same executive and customer numbers in the same minute can both match. One search hit is still not proof that the hit belongs to the session that timed out. The v1 bulk filters documented on the Call Details page do not include `CustomField`.

## What the docs show

| Mechanism | Documented | Usable before sandbox |
|-----------|------------|------------------------|
| `CustomField` on `POST /v1/Accounts/{account_sid}/Calls/connect` | Yes. Maximum 128 characters. The Connect page says it is passed through to `StatusCallback` | Not yet. The v1 details sample does not show it. A callback echo is not authenticated |
| Client correlation id other than `CustomField` | Not found on the Connect page | No |
| Idempotency key | Not found on the Connect page | No |
| Immutable request reference returned before the call is queued | The response `Call.Sid` is documented. It is absent when the body is lost | No |
| Search by session metadata | Not in the v1 bulk filter list | No |
| Authenticated `GET` by a known `Call.Sid` | Yes, Call Details v1 `details=true` | Yes, once a Sid is already bound |

`CustomField` set to the CRM session id is the only documented candidate that could bind one provider call to one session. It counts only if an authenticated read of that `Call.Sid` returns the same value. A callback that repeats it does not count. Sandbox V09 and V15 have to show that round-trip. Until they pass, the field is unverified.

## Unknown state

When the connect HTTP result is timeout, a dropped body, or an unclassified status:

- Persist `dispatch_state = unknown`.
- Do not set `provider_call_sid` from a search.
- Do not call connect again.
- Do not insert `verified_contact_evidence`.
- Do not resolve the escalation timer.

Authorized recovery, after V09 passes, is a person with admin role selecting a `Call.Sid` whose authenticated read contains that session id and no other session already owns it. If the read has no correlation value, the session stays `unknown`. Simultaneous same-number calls are the case that forbids automatic attachment.

This is not exactly-once initiation. The provider may have placed the call even though the CRM did not see the Sid.
