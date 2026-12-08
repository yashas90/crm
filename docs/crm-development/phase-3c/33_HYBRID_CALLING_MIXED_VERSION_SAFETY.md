# Hybrid calling mixed-version safety

Migration 0073 still requires the old ownership writers to be drained before episode-aware processing. This channel adds further rules.

Old `POST /api/calls/log`, old native clients, and delayed mobile sync remain Domain A. They must not resolve a timer. Old schedulers must not run the new job. A new worker must not treat a `call_records` row as evidence. A callback that arrives before the verified worker is deployed is not reconstructed after the fact into a verified call. Pending `unknown` dispatches are not retried into a second dial. No historical `call_records` row is marked verified. The feature is not activated by the migration.

Future sequence, not executed:

1. Escalation disabled.
2. Drain old ownership writers.
3. Apply a schema only after it is separately approved.
4. Deploy assignment writers that insert timers when enabled.
5. Deploy session, inbox, and evidence writers.
6. Sandbox-verify the provider reads in `26_EXOTEL_CAPABILITY_AND_PROVENANCE_REVIEW.md`.
7. Confirm voice callbacks are not accepted as evidence.
8. Confirm a delayed E1 event does not resolve E3.
9. Confirm one internal notification and no push.
10. Confirm one scheduler owner.
11. Finish integrated acceptance.
12. An administrator enables the schedule in a later explicit decision.

Before evidence and escalation rows exist, drop the new tables. After they exist, fix forward. Do not delete the inbox, evidence, escalation rows, or notifications.
