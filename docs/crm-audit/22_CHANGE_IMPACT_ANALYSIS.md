# 22 — Change Impact Analysis

## What must be protected

1. Lead phone uniqueness / merge semantics
2. Call metrics classification (single definition in `@propninja/types/call-metrics`)
3. Auth middleware order and public mount list
4. Migration forward-only discipline
5. Min mobile app version + APK rollout pairing
6. Meta webhook verification
7. User delete + reassignment integrity

## Safe-ish independent changes

- Copy/UI polish within one screen
- New report columns that reuse existing aggregates
- Additional message templates
- Non-auth public marketing pages

## Coordinated changes required

| Change | Must touch |
|--------|------------|
| New lead status | DB check, types, web filters, mobile sheets, reports, scoring |
| New role | types permissions, API helpers, web sidebar, mobile nav |
| Call counting rule | types classifyCall, combinedCallStats, tests, mobile outcome, report UI copy |
| Tracking interval | env, mobile native, API validation, settings UI |

## Regression test minimum for lead/call changes

- API unit: leadPhone, combinedCallStats, callsReportScope
- Mobile: callLogNative, useAutoDialerCallLog
- Web: calls report filters
- Manual: one agent dial lead + report refresh
