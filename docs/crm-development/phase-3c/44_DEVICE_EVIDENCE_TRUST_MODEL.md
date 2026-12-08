# Device evidence trust model

D-3C-02 still requires a verified successful outbound call, or a genuine unsuccessful outbound call backed by trustworthy evidence that the attempt happened. Technical failures do not count. Dialer taps, notes, status changes, unverified manual entries, and previous-episode events do not count. This document does not change that standard. It asks management which level, if any, meets it.

Device rows are not telecom-provider evidence. No level below 4 is independently verified.

| Level | What it is | Stops the 30-minute timer today |
| --- | --- | --- |
| 0 | Executive-selected outcome on `POST /api/calls/log` | No |
| 1 | Server session that authorized a dialer launch, with no call-log row | No. The session is not a call |
| 2 | One matching Android outgoing call-log row bound to that session and episode | No, until a separate approval |
| 3 | Level 2 plus extra device signals such as install id and permission state | No. Those signals do not prove the call. They are still the handset's report |
| 4 | A telephony provider or carrier record authenticated to the server | Not available. Cloud telephony is not the primary workflow |

## What a matching outgoing row can support

A Level 2 match can support only this statement: the handset's call log contains an outgoing row for that destination inside the session window, with the duration and type the log stored.

It cannot reliably establish any of the following:

- That the carrier completed the attempt. The log can be missing, delayed, edited, or OEM-specific.
- That a person answered. A positive duration can be an IVR, a carrier message, or voicemail.
- That zero duration is customer no-answer, busy, rejection, or a radio failure. The log does not carry a reliable cause.
- Customer rejection as distinct from a local cancel.
- Voicemail as distinct from a short conversation.

`CallLog.Calls.TYPE` values such as rejected are not accepted as verified outgoing attempts. They also are not mapped to a CRM disposition by the server.

## Management decision required for D-3C-02

The pending question is whether Level 2 may count as the "trustworthy evidence that an outbound attempt happened" in D-3C-02.

- If management wants Mode A only, Level 2 does not stop the timer. Personal SIM calling still logs operational history. The timer stays fail-closed. Genuine unsuccessful contact is not claimed.
- If management wants Mode B, it must say so in writing, and it must accept that Mode B proves a matching handset outgoing row, not a connected human conversation and not a genuine no-answer. Zero duration and a missing row still do not resolve the timer. Positive duration still does not by itself prove a customer conversation. D-3C-11 remains pending, so Mode B still does not change TCF or incentives.

Until that written choice, implementation stays fail-closed. No session, missing log, permission denial, or executive disposition resolves the escalation.

Mode A is stricter and will leave many real personal-SIM attempts unresolved, because this design has no Level 4 source. Mode B matches the personal-SIM decision but is weaker than D-3C-02's words if those words are read to require proof of a genuine customer outcome. That conflict is the decision. It is not resolved here.
