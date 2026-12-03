# 05 — Feature Status Matrix

Classification rules: a feature is **VERIFIED WORKING** only with runtime evidence from this Phase 0 session. Most production CRM features are **IMPLEMENTED – RUNTIME UNVERIFIED**.

| ID | Feature | Module | Status | UI | API | DB | Tests |
|----|---------|--------|--------|----|-----|-----|-------|
| L1 | Lead list/filter | Leads | IMPLEMENTED – RUNTIME UNVERIFIED | Y | Y | Y | Partial |
| L2 | Lead detail | Leads | IMPLEMENTED – RUNTIME UNVERIFIED | Y | Y | Y | Partial |
| L3 | Bulk import | Leads | IMPLEMENTED – RUNTIME UNVERIFIED | Y | Y | Y | Partial |
| L4 | Meta lead ingest | Integrations | IMPLEMENTED – RUNTIME UNVERIFIED | Y | Y | Y | Partial |
| L5 | Google Ads ingest | Integrations | IMPLEMENTED – RUNTIME UNVERIFIED | Settings | Y | Y | Partial |
| L6 | Assignment rules | Leads | IMPLEMENTED – RUNTIME UNVERIFIED | Y | Y | Y | Partial |
| C1 | Log call | Calls | IMPLEMENTED – RUNTIME UNVERIFIED | Mobile/Web | Y | Y | Partial |
| C2 | Calling report | Reports | IMPLEMENTED – RUNTIME UNVERIFIED | Y | Y | Y | Partial |
| C3 | Device call log sync | Tracking | IMPLEMENTED – RUNTIME UNVERIFIED | Mobile | Y | Y | Partial |
| C4 | Call recording playback | Calls | NOT IMPLEMENTED | N | N | N | N |
| V1 | Site visits | Visits | IMPLEMENTED – RUNTIME UNVERIFIED | Y | Y | Y | Partial |
| V2 | Public visit token | Visits | IMPLEMENTED – RUNTIME UNVERIFIED | Y | Y | Y | Partial |
| P1 | Projects/units | Projects | IMPLEMENTED – RUNTIME UNVERIFIED | Y | Y | Y | Partial |
| W1 | WhatsApp blaster | Comms | IMPLEMENTED – RUNTIME UNVERIFIED | Y | Y | Y | Partial |
| T1 | TCF closures | Sales | IMPLEMENTED – RUNTIME UNVERIFIED | Y | Y | Y | Partial |
| I1 | Incentives | Sales | IMPLEMENTED – RUNTIME UNVERIFIED | Y | Y | Y | Partial |
| TR1 | GPS tracking | Tracking | IMPLEMENTED – RUNTIME UNVERIFIED | Y | Y | Y | Partial |
| A1 | User admin | Admin | IMPLEMENTED – RUNTIME UNVERIFIED | Y | Y | Y | Partial |
| H1 | HRMS attendance/payroll | HRMS | NOT IMPLEMENTED | — | — | — | — |
| X1 | Exotel telephony | Comms | NOT IMPLEMENTED | — | — | — | — |
| X2 | AI transcription | Comms | NOT IMPLEMENTED | — | — | — | — |
| REG | Self-register | Auth | DISABLED / STUB | Message only | — | — | — |
| DEMO | Demo auth bypass | Auth | DISABLED for login | — | Flag unused for login | — | Docs drift |

## Counts (approximate)

| Status | Count |
|--------|------:|
| IMPLEMENTED – RUNTIME UNVERIFIED | ~55+ major features |
| PARTIALLY IMPLEMENTED | ~10 |
| NOT IMPLEMENTED | ~15 (HRMS, Exotel, AI, recordings, …) |
| DISABLED / STUB | ~2 |
| VERIFIED WORKING (this session) | 0 product features (health endpoint historically verified in prior ops chats only) |
