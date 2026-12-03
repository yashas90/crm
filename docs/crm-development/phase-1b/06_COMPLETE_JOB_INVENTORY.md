# 06 — Complete Job Inventory

Source: `apps/api/src/jobs/*` + `lib/jobQueue.ts` + boot hooks in `index.ts`.

| Job ID | Purpose | Schedule | Legacy | BullMQ | Side effects | Overlap risk (pre-1B) |
|--------|---------|----------|--------|--------|--------------|------------------------|
| age-out-new-leads | Age stale NEW leads | 5m | Yes | Yes | DB status | **Yes** |
| purge-expired-leads | Purge expired/soft-deleted | 15m | Yes | Yes | DB delete | **Yes** |
| purge-expired-tracking | GPS retention purge | ~24h | Yes | Yes | DB delete | **Yes** |
| tracking-health-eval | Device health alerts | 5m | Yes | Yes | Alerts | **Yes** |
| sla-breach-sync | SLA flags + notify | 15m | Yes | Yes | DB + push | **Yes** |
| task-due-notifications | Task due push | 5m | Yes | Yes | Notifications | **Yes** |
| lead-scoring | Score leads | 6h | Yes | Yes | DB | No dual-start when BullMQ (legacy only if !durable) |
| followup-reminders | Follow-up window notify | 2m | Yes | Yes | Notifications | No dual-start |
| site-visit-reminders | Site visit notify | 5m | Yes | Yes | Notifications | No dual-start |
| daily-followup | Daily follow-up jobs | 15m | Yes | Yes | DB/notify | No dual-start |
| na-pool-release | NA pool release | 30s | Yes | Yes | DB | No dual-start |
| refresh-session-cleanup | Refresh token purge | 6h | Yes | Yes | DB | No dual-start |
| meta-sync / asset | Pages/forms/campaigns | 5m | Yes (legacy) | Yes | Graph API | Distinct paths; continuity separate |
| meta-capi-send | CAPI flush | 2m | No | Yes | Meta | BullMQ only |
| meta-insights-sync | Insights | 6h | No | Yes | Meta | BullMQ only |
| meta-token-refresh | Token refresh | 1h | No | Yes | Meta tokens | BullMQ only |
| meta-lead-ingest | Webhook durable ingest | On demand | Fallback | Yes | Lead create | Deduped |
| meta-lead-continuity | In-process pull/retry | Continuous | Always* | No | Lead pull | Intentional independent |
| whatsapp-blaster | Outbound WA queue | 1s | Yes | No | WhatsApp | Multi-replica without lock (fixed) |
| contact-pool | Pool maintenance | Interval | Yes | No | DB | In-process only |
| approval | Approval processing | Interval | Yes | No | DB | In-process only |
| leaderboard | Leaderboard refresh | Interval | Yes | No | DB | In-process only |
| google-ads-lead-sync | Ads lead sync | Env interval | Boot | No | External + DB | Gated by SCHEDULER_MODE |
| followup-notification | Separate notify job | Boot | Boot | No | Notify | Gated by SCHEDULER_MODE |
| report-email | Report emails | Boot | Boot | No | Email | Gated by SCHEDULER_MODE |
| reclassify-zero-duration | One-shot classify | Startup | Startup | No | DB | Once per boot |
| memory prune | Rate-limit maps | 15m | Always when jobs on | — | Memory | N/A |

\*Skipped when `SCHEDULER_MODE=disabled` or Vitest.

**Overlapping business jobs identified (pre-fix): 6** — age-out, purge leads, purge tracking, tracking health, SLA, task-due.
