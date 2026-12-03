# 02 — Authorization Audit

## Reported omissions

Web middleware `DASHBOARD_PREFIXES` omitted `/locations` and `/calling-data`, allowing unauthenticated HTML shell access while API data still required JWT.

## Web

| Path | Before | After | Exploitability |
|------|--------|-------|----------------|
| `/locations` and nested | No session redirect | Session required | Confirmed gap — shell leak |
| `/calling-data` | No session redirect | Session required | Confirmed gap — shell leak |

Client layouts still call APIs with credentials; without JWT those calls 401. Gap was **shell/session UX**, not silent data dump.

## API — `/api/locations`

Mounted at `app.route("/api/locations", locationRoutes)` behind global `authMiddleware` on `/api/*`.

| Method | Route | Auth | Role gate | Notes |
|--------|-------|------|-----------|-------|
| GET | `/config` | JWT | Any authenticated | Agent config |
| GET | `/me/status` | JWT | Any authenticated | Self |
| POST | `/ping`, `/ping/bulk` | JWT | Authenticated agent device | Self writes |
| POST | `/device`, `/heartbeat`, `/call-logs` | JWT | Authenticated | Self writes |
| GET | `/live`, `/health`, `/alerts`, `/settings`, `/history`, `/call-logs` | JWT | **admin only** (`requireAdmin`) | GPS/call privacy |
| PATCH | `/settings` | JWT | admin | |
| POST | `/agents/:id/enable\|disable` | JWT | admin | |

**Managers** intentionally cannot read live GPS/history (admin-only). Documented business rule — not expanded in 1B.

Unauthenticated → **401** via `authMiddleware`. Agent/manager on admin routes → **403**.

## API — calling-data (no `/api/calling-data` mount)

Web UI `/calling-data` uses `/api/admin/*` and agents use `/api/agent/*`.

| Mount | Gate |
|-------|------|
| `/api/admin/*` contact pool | `isAdmin` middleware on `*` |
| `/api/agent/*` contact pool | `role === "agent"` middleware on `*` |

Agent list endpoints pass `agentId: authUser.id` — no cross-agent IDOR on `my-contacts`.

## Verdict

| Finding | Status |
|---------|--------|
| Web middleware omit locations/calling-data | **Confirmed and fixed** |
| API locations missing JWT | **False positive** (global auth) |
| API locations missing admin gate on sensitive reads | **Not reproducible** (requireAdmin present) |
| API calling-data open | **False positive** (admin/agent mounts) |
| Manager GPS access | **Intentional admin-only** — approval needed to change |
