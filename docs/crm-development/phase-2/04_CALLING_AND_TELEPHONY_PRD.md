# 04 — Calling and Telephony PRD

## Business problem

Sales productivity is measured primarily through calling discipline and **connected talk-time on lead-related calls**. Incorrect metrics or dual telephony stacks create trust failures with management.

## Current implementation

| Area | Evidence |
|------|----------|
| CRM call logs | CALL-001 `/api/calls` |
| Mobile native dial + auto log | CALL-002 DialPad |
| Device CallLog sync | CALL-003 `agent_call_logs` |
| Combined report (CRM + calling-data + lead-matched device) | CALL-004 / REPORT-001; ADR-004; Phase 1C CALL-R2 **RV** |
| Contact pool / limits | CALL-005 |
| Zero-duration reclassify | CALL-006 |
| Twilio | Used for **SMS** (COMM-003), not primary voice trunk |
| Exotel / recordings / AI | CALL-007–009 **MISSING** |

Connected talk-time vs total duration: answered filter uses `MIN_TALK_SECONDS` (default 3) in call talk-time helpers — **do not change formulas** (invariant). Residual OEM variance: KI-04.

## Proposed Exotel architecture (design only)

```
Web/Mobile click-to-call → API originates via Exotel → PSTN
Exotel webhooks → signed ingest → call_records (provider ids)
Recordings → object storage (R2) with ACL → CALL-007 playback
Historical native/device logs → remain immutable; reports union by phone_key + time
```

### Capability matrix (provider verification required)

| Capability | Desired | Verify with Exotel before commit |
|------------|---------|----------------------------------|
| Click-to-call / virtual numbers | Y | API product SKU |
| Inbound routing | Y | Number provisioning |
| Recording + retention controls | Y | Storage + compliance |
| Transcription / AI summary | Optional | Partner vs self |
| Duplicate callback protection | Y | Idempotency keys + DB unique |
| Consent / DNC | Y | Align `dnc_phones` |

## Migration strategy (historical data)

1. Keep `call_records`, `agent_call_logs`, contact-pool logs as-is.
2. Add provider namespace fields when Exotel ships (no rewrite of past durations).
3. Reports continue ADR-004 merge; new provider events enter same pipeline.
4. Dual-run period: native dialer remains for agents without Exotel seats.

## Explicit non-goals (Phase 2)

No formula changes, no live Exotel account access, no implementation.
