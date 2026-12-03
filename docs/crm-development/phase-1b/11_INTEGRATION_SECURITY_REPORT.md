# 11 — Integration Security Report

| Provider | Mechanism | Status |
|----------|-----------|--------|
| Meta Lead Ads | `X-Hub-Signature-256` HMAC; verify token GET; required when `META_WEBHOOK_ENABLED` / production | **Preserved**; signature fail → 403 |
| WhatsApp Cloud | Same Meta HMAC pattern | **Preserved** |
| Portal webhooks | Opaque path token + rate limit | Token no longer logged in full (**fixed**) |
| Twilio | Server-side API credentials | No webhook auth change |
| Resend | API key | No change |
| Google Ads | OAuth refresh / sync job | Gated by scheduler disable |
| Google Calendar | OAuth callback public path | Preserved |
| Expo push | Access token optional | No change |
| Cloudflare R2 | Signed access keys | No change |

## Findings

| ID | Finding | Mark |
|----|---------|------|
| I1 | Portal error logged raw webhook token | **Confirmed and fixed** |
| I2 | Meta/WA accept without signature when no secret in non-production | **Confirmed and deferred** (dev DX); production requires signature |
| I3 | Document view pre-auth signed URL (Phase 0 S4) | **Confirmed and deferred** — needs separate design |

No live provider accounts accessed. No credential changes.
