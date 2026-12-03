# 14 — Mobile App Audit

**Evidence:** `apps/mobile` Expo 53, navigation, plugins, screens.

## Purpose

Field CRM for agents/managers: dialing, auto call logging, calling-data queue, GPS tracking, site visits, leads, pipeline, tasks, notifications, leaderboard.

## Navigation

Login → LocationConsent / ForceUpdate → MainTabs (Home, Leads, Pipeline, Today/Team, Dial, Calling, My Leads, Visits, Tasks, Alerts, Ranks, Profile stack).

## Native capabilities

| Plugin | Role |
|--------|------|
| withCallLogModule | READ_CALL_LOG talk seconds |
| withBulletproofTracking | Battery + WorkManager watchdog |
| withAndroidDialerQueries | Dialer intents |
| expo-location + background | Always-on tracking |
| expo-notifications | Push |

## Parity vs web

| Stronger on mobile | Missing on mobile |
|--------------------|-------------------|
| Dial pad / SIM call log | Full reports/analytics |
| Field GPS consent | Meta/admin settings |
| Calling queue UX | TCF / incentives / approvals |
| Offline queues | Live location admin map |

## Known quality risks (from history + code)

- Auto-log duration races / OEM UNKNOWN call types (partially mitigated server-side in calling reports)
- Metro OOM during APK builds (workers capped in scripts)
- Min app version enforced by API (426)

## Tests

Jest unit tests + Maestro YAML flows (login, create-lead, log-call, tasks).
