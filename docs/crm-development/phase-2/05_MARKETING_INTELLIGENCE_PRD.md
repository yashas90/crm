# 05 — Marketing Intelligence PRD

## Current

- Meta lead webhooks + continuity job (LEAD-011); Graph client; facebook_* tables.
- Google Ads poll job (LEAD-012).
- Portal website ingest (LEAD-013).
- Source / funnel / analytics reports (LEAD-014, REPORT-002/003/005/007 PARTIAL).
- No live account access in Phase 1C — integrations mocked/not called.

## Business problem

Management needs campaign-level quality and unit economics (CPL → CPQL → CPSV → CPB → revenue), not only lead counts.

## Proposed (design)

| Capability | Data source | Notes |
|------------|-------------|-------|
| Real-time ingest health | Webhook/job lag, error tables | Admin integrations hub |
| Campaign-wise lead quality | leads × source × stage conversion | Reuse funnel |
| Cost tracking | Meta/Google spend APIs | Needs tokens + permissions |
| CPL / CPQL / CPSV / CPB | Spend ÷ counts | REPORT-007 completion |
| Revenue attribution | Bookings × source | Attribution window decision D-MKT-02 |
| Creative performance | Ad creative IDs if available | Provider-dependent |
| Offline conversions | CAPI / Google enhanced conversions | Existing CAPI pending events — outbox related |
| Duplicate attribution | phone_key merges | Policy D-LEAD-03 |

## Provider requirements (no live access)

- Meta: ads_read, leads, spend; page/form mapping already partially stored.
- Google Ads: customer/campaign metrics + lead form extensions where used.
- Portal: signed webhooks (KI-11).

## Strategy

**IMPROVE** existing ingest + reports; **NEW** cost/profitability layer. Do not rebuild attribution outside API.
