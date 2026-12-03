# 03 — Endpoint Permission Matrix (locations + calling-data)

Roles: `admin` | `manager` | `agent`. Public integration routes excluded.

## Before → After (web shell)

| Route | Unauth before | Unauth after | Auth roles |
|-------|---------------|--------------|------------|
| `/locations*` | Shell served | Redirect `/login` | Any session cookie |
| `/calling-data` | Shell served | Redirect `/login` | Any session cookie |

API authorization unchanged except regression coverage.

## `/api/locations`

| Method | Path | Unauth | agent | manager | admin |
|--------|------|--------|-------|---------|-------|
| GET | `/config` | 401 | 200 | 200 | 200 |
| GET | `/me/status` | 401 | 200 | 200 | 200 |
| POST | `/ping` | 401 | 201* | 201* | 201* |
| POST | `/ping/bulk` | 401 | 201* | 201* | 201* |
| POST | `/device` | 401 | 200 | 200 | 200 |
| POST | `/heartbeat` | 401 | 200 | 200 | 200 |
| POST | `/call-logs` | 401 | 201* | 201* | 201* |
| GET | `/live` | 401 | 403 | 403 | 200 |
| GET | `/health` | 401 | 403 | 403 | 200 |
| GET | `/alerts` | 401 | 403 | 403 | 200 |
| GET | `/settings` | 401 | 403 | 403 | 200 |
| PATCH | `/settings` | 401 | 403 | 403 | 200 |
| GET | `/history` | 401 | 403 | 403 | 200 |
| GET | `/call-logs` (query) | 401 | 403 | 403 | 200 |
| POST | `/agents/:id/enable` | 401 | 403 | 403 | 200 |
| POST | `/agents/:id/disable` | 401 | 403 | 403 | 200 |

\*Subject to tracking schedule / validation.

## Calling-data API

| Method | Path | Unauth | agent | manager | admin |
|--------|------|--------|-------|---------|-------|
| GET | `/api/admin/calling-overview` | 401† | 403 | 403 | 200 |
| GET | `/api/admin/contact-pool` | 401† | 403 | 403 | 200 |
| GET | `/api/admin/export-contacts` | 401† | 403 | 403 | 200 |
| POST | `/api/agent/request-data` | 401† | 200 | 403 | 403 |
| GET | `/api/agent/my-contacts` | 401† | 200 (own) | 403 | 403 |
| GET | `/api/agent/daily-status` | 401† | 200 | 403 | 403 |

†When route middleware runs without `authUser`, admin/agent handlers return **403**; global `authMiddleware` returns **401** first on the live app.
