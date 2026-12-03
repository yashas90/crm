# 15 — Performance and Scalability

**Measured:** not load-tested this phase. See also `docs/QUERY_PERFORMANCE.md`.

## Code-level observations (VERIFIED / ASSUMED)

| Topic | Observation | Label |
|-------|-------------|-------|
| Lead list | Heavy filters + indexes on phone_key/org | VERIFIED indexes |
| Calling report | Loads CRM + data + device events then JS aggregate | May stress large date ranges — ASSUMED |
| N+1 | Possible in some list mappers | ASSUMED — spot-check before changes |
| Response cache | Middleware present | VERIFIED |
| Pagination | Common on lists | VERIFIED patterns |
| Mobile | Deferred startup, query stale times, offline queue caps | VERIFIED intent |
| Redis | Optional rate limits / BullMQ | VERIFIED |

## Growth scenarios (theoretical)

| Scale | Assessment |
|-------|------------|
| 100 agents | Likely OK if indexes + Redis + report date bounds |
| 500 agents | Tracking pings + call logs volume needs partitioning/retention discipline |
| 1000 agents | Background dual-schedulers + unbounded report windows risky |
| 100k leads | Feasible with current indexes if list queries stay selective |
| 1M leads | Needs archival, stricter pagination, possibly read replicas |

## Bottleneck candidates

1. Combined call report aggregation in Node for wide date ranges
2. Meta continuity + Graph polling
3. WhatsApp blaster 1s loop
4. Location ping bulk ingest
5. Document uploads without CDN caching strategy review
