# 12 — Third-Party Integration Audit

Never include secret values. Status based on code + env schema.

| Provider | Purpose | Env names (examples) | Auth | Status |
|----------|---------|----------------------|------|--------|
| Meta Graph / Webhooks / CAPI | Ad leads, assets, conversion | `META_*`, `PAGE_ACCESS_TOKEN`, `META_CAPI_ENABLED` | App secret, page token, OAuth | IMPLEMENTED – RUNTIME UNVERIFIED |
| WhatsApp Cloud API | Templates, send, blaster | `WHATSAPP_API_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_VERIFY_TOKEN` | Bearer token | IMPLEMENTED – RUNTIME UNVERIFIED |
| Twilio | SMS | `TWILIO_*` | Account SID/token | IMPLEMENTED – RUNTIME UNVERIFIED |
| Resend | Transactional + report email | `RESEND_API_KEY`, `RESEND_FROM_EMAIL` | API key | IMPLEMENTED – RUNTIME UNVERIFIED |
| Google Ads | Lead form poll | `GOOGLE_ADS_*` | OAuth refresh | IMPLEMENTED – RUNTIME UNVERIFIED |
| Google Calendar | Visit sync | `GOOGLE_CLIENT_*`, `GOOGLE_REDIRECT_URI` | OAuth | IMPLEMENTED – RUNTIME UNVERIFIED |
| Cloudflare R2 | Documents/media | `CLOUDFLARE_R2_*` | S3 keys | IMPLEMENTED – RUNTIME UNVERIFIED |
| Expo Push | Mobile notifications | `EXPO_ACCESS_TOKEN` | Access token | IMPLEMENTED – RUNTIME UNVERIFIED |
| Sentry | Errors | `SENTRY_DSN` | DSN | IMPLEMENTED – RUNTIME UNVERIFIED |
| Portal webhooks | 99acres-style ingest | Portal token in DB | Shared token | IMPLEMENTED – RUNTIME UNVERIFIED |
| Exotel | Telephony | — | — | NOT IMPLEMENTED |
| WATI / Gupshup | WA BSP | — | — | NOT IMPLEMENTED |
| eSSL / eTimeTrack | Biometric | — | — | NOT IMPLEMENTED |
| Payment / e-sign | — | — | — | NOT IMPLEMENTED |

## Retry / failure

- Meta failed lead retry + continuity jobs: VERIFIED
- BullMQ Meta webhook ingest / CAPI flush: VERIFIED
- WhatsApp blaster 1s tick: VERIFIED
- Dual scheduler risk: see security S2

## Sandbox vs production

Cannot confirm production account linkage without triggering live calls/messages (**forbidden**). Treat as **code-complete, production-verification blocked**.
