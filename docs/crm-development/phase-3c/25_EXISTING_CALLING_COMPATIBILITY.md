# Existing calling compatibility

Domain A is unchanged by D-3C-08.

| Surface | Role after the hybrid decision |
|---------|--------------------------------|
| `POST /api/calls/log` | Still the only live `call_records` insert. Does not resolve an escalation timer |
| `callService.logCall` | Unchanged. Client `outcome` and `started_at` stay operational fields |
| `call_records` | Operational history. Not backfilled and not marked verified |
| Android dialer, SIM calling, manual log, `mobile-auto` | Unchanged. `classifyNativeTalk(null)` still becomes `no_answer` when no call-log row is read. That row is not verified evidence |
| Calling-data module, dispositions, call history | Unchanged |
| Talk-time, TCF, incentives, daily targets, leaderboards, call reports | Unchanged. Verified evidence is not an input |
| Authorization and rate limits | Unchanged. The verified action uses the same lead edit permission |
| Three-day `sla_breached_at` and `slaBreachJob` | Unchanged |

A verified provider call is not written into `call_records` unless management later approves one operational representation per logical call. Until then the two stores stay distinct, so a verified call is not counted twice and existing formulas do not move. Duration for any future mapping would have to use the customer leg, not the executive leg. That mapping is not approved.

`users.phone` is nullable. The verified channel copies it inside the lead lock. If it is null, the verified action is refused. The client cannot type a different agent number.
