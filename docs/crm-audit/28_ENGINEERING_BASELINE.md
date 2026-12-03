# 28 — Engineering Baseline (Phase 0.1)

**Captured:** 2026-12-03  
**Constraint:** Analysis only. No app source, lockfile, migrate, seed, deploy, or live notification changes.

---

## 1. Git baseline

| Field | Value |
|-------|-------|
| Branch | `main` |
| Commit SHA | `1a415e1e303e6ae7631197ab0cb42f0b1a85da69` |
| Working tree (app code) | Clean — no modified tracked application files |
| Untracked | `docs/crm-audit/` only (Phase 0 + 0.1 audit docs + `scripts/count-inventory.mjs`) |
| Staged changes | None observed |

Do not treat audit docs as application deltas until management chooses to commit them.

---

## 2. Toolchain versions (this workstation)

| Tool | Version |
|------|---------|
| Node | `v22.19.0` (CI uses Node 20) |
| pnpm | `9.15.9` |
| Turborepo | `2.9.16` |
| `node_modules` | Present |
| `pnpm-lock.yaml` | Present |

**Framework versions (from package.json):**

| Component | Version |
|-----------|---------|
| Next.js (web) | `15.3.9` |
| Hono (api) | `^4.7.11` |
| Expo (mobile) | `~53.0.11` |
| Drizzle ORM | `^0.44.2` |
| drizzle-kit | `^0.31.1` |

**PostgreSQL:** Local installs of folders `17` and `18` under Program Files; TCP `5432` is listening on loopback. Exact `SHOW server_version` not confirmed (`psql` client not on PATH). CI image is `postgres:16`. Treat local PG major as **likely ≥17**, not proven 16.

---

## 3. Environment classification (names + connectivity class only)

**Present env files (values not recorded):**

| Path | Classification |
|------|----------------|
| `apps/api/.env` | Local development |
| `packages/db/.env` | Local development |
| `apps/web/.env.local` | Local development |
| `apps/mobile/.env` | **Points API URL to remote/cloud host** — treat as production-connected client config |
| `apps/web/.env.vercel.production` | Production Vercel artifact — do not use for local runs |
| `.env.local` (root) | Vercel OIDC token present — not used this phase |

**Key names observed in `apps/api/.env`:**  
`ALLOW_DEMO_AUTH`, `AUTH_JWT_SECRET`, `DATABASE_URL`, `DEMO_*`, `GOOGLE_ADS_*`, `META_*`, `NODE_ENV`, `PAGE_ACCESS_TOKEN`, `PORT`, `META_APP_SECRET`, `META_FORM_IDS`, `META_PAGE_ID`, `META_VERIFY_TOKEN`.

**Key names in `apps/api/.env.example` (required/documented):**  
`DATABASE_URL`, `AUTH_JWT_SECRET`, `CORS_ORIGINS`, `DATABASE_POOL_MAX`, `ALLOW_DEMO_AUTH`, `DEMO_*`, `MIN_MOBILE_APP_VERSION`, `MOBILE_UPDATE_URL`, `NODE_ENV`, `PORT`, `TRACKING_*`.

**Connectivity class:**

| Service | Class |
|---------|-------|
| `apps/api` `DATABASE_URL` | `LOCAL_LOOPBACK` |
| `packages/db` `DATABASE_URL` | `LOCAL_LOOPBACK` |
| `apps/web` `NEXT_PUBLIC_API_URL` | `LOCAL_LOOPBACK` |
| `apps/mobile` `EXPO_PUBLIC_API_URL` | `REMOTE_OR_CLOUD_HINT` |
| `REDIS_URL` in api `.env` | **Absent** → BullMQ path inactive locally; in-process timers would run if API started |
| `ALLOW_DEMO_AUTH` | `true` (local) |

**Runtime isolation decision:**

- Safe to run **isolated unit tests / tsc / lint** with `DATABASE_URL` cleared or pointing at local.
- **Do not start** `pnpm dev` / API process against unknown DB without confirming isolation (workers mutate state; Meta continuity timers run).
- **Do not start mobile** against the configured remote API for verification.
- Full `pnpm test` / `pnpm check:ci` / migrate / seed **not executed** in Phase 0.1 (would touch local DB via CI-like migrate/seed paths).

---

## 4. Repository commands (authoritative)

Root (`package.json`):

| Intent | Command |
|--------|---------|
| Dev all | `pnpm dev` — **not run** (starts workers) |
| Build all | `pnpm build` — not run (heavy; defer) |
| Lint | `pnpm lint` |
| Format check | `pnpm format:check` |
| Format+lint write | `pnpm check` — **avoid** in audit (writes) |
| CI gate | `pnpm check:ci` — migrate+seed+lint+test+build — **not run** |
| All tests | `pnpm test` / `turbo test` |
| DB migrate | `pnpm db:migrate` — **forbidden this phase** |
| DB seed | `pnpm db:seed` — **forbidden this phase** |
| Wipe | `pnpm db:wipe` — **forbidden** |
| Railway build/start | `railway:build` / `railway:start` — **not run** |

Scoped:

| Intent | Command |
|--------|---------|
| API unit tests | `pnpm --filter @propninja/api test -- <pattern>` |
| Types tests | `pnpm --filter @propninja/types test` (includes `tsc --noEmit`) |
| UI tests | `pnpm --filter @propninja/ui test` |
| API typecheck | `pnpm --filter @propninja/api exec tsc --noEmit` |
| Web typecheck | `pnpm --filter @propninja/web exec tsc --noEmit` |
| Mobile typecheck | `pnpm --filter @propninja/mobile exec tsc --noEmit` |
| DB typecheck | `pnpm --filter @propninja/db exec tsc --noEmit` |
| Inventory script | `node docs/crm-audit/scripts/count-inventory.mjs` |

---

## 5. Test / build configuration

| Area | Config |
|------|--------|
| API / web / types / ui | Vitest |
| Mobile | Jest (Expo) |
| Web e2e | Playwright (CI `web-e2e` job) |
| CI | `.github/workflows/ci.yml` — Postgres 16 service, migrate, seed, lint, test, build |
| Lint | Biome via Turbo `lint` tasks |
| API integration tests | Skip/require live `DATABASE_URL` (do not assume safe against prod) |

---

## 6. Phase 0.1 safe command results

| Command | Result |
|---------|--------|
| `node docs/crm-audit/scripts/count-inventory.mjs` | PASS — counts below |
| `@propninja/types` vitest (10 files / 68 tests) | PASS; package script then **FAIL** on `tsc --noEmit` (stale fixture vs `Lead`) |
| `@propninja/api` selected unit tests (39) | PASS with `DATABASE_URL`/`REDIS_URL` cleared |
| `@propninja/ui` tests (4) | PASS |
| `@propninja/api` `tsc --noEmit` | PASS |
| `@propninja/web` `tsc --noEmit` | PASS |
| `@propninja/db` `tsc --noEmit` | PASS |
| `@propninja/mobile` `tsc --noEmit` | **FAIL** — test fixtures + one screen prop duplicate |
| `pnpm lint` | **FAIL** — `@propninja/db` CRLF / formatter (4 errors); not functional defects |
| `pnpm build` / `pnpm check:ci` / migrate / seed / `pnpm dev` | **Not run** (isolation / safety) |

---

## 7. Exact inventory counts (re-verified)

Source: `docs/crm-audit/scripts/count-inventory.mjs` + schema check constraint.

| Metric | Exact count | Notes |
|--------|------------:|-------|
| Applications | 3 | api, web, mobile |
| Shared packages | 5 | db, types, ui, brand, config |
| `pgTable` definitions | **92** | Phase 0 said 93 — **corrected** |
| SQL migrations | **73** | `packages/db/migrations/*.sql` |
| Web `page.tsx` routes | **68** | App Router pages |
| Mobile `*Screen.tsx` | **32** | under `apps/mobile/src/screens` |
| API route source files | **47** | `apps/api/src/routes` (excl. tests) |
| `app.route` mounts in `index.ts` | **48** | includes `/health` + dual `/api/documents` |
| Route method registrations (approx) | **364** | `.get/.post/.put/.patch/.delete` on routers; includes nested paths — **not** unique public URLs |
| Distinct HTTP surface (prior approx) | ~200+ unique paths | Prefer 364 registrations as upper bound; OpenAPI absent |
| Test files | **227** | `*.test.ts(x)` under apps+packages |
| `it(` blocks | **1070** | approximate case count |
| Permission string literals | **112** | `packages/types/src/permissions.ts` |
| Job source files | **21** | `apps/api/src/jobs` excl. tests |
| User roles | **3** | `admin`, `manager`, `agent` (DB check) |
| Background dual path | Yes | BullMQ if Redis; else in-process; Meta continuity always; subset also overlaps when BullMQ on |

---

## 8. Middleware / auth corrections (baseline facts)

- Web JWT: **HttpOnly cookie**; `getToken()` returns `null`; localStorage holds user profile only (`propninja_user`). Phase 0 S1 “JWT in localStorage” is **outdated**.
- Session gate cookie: `propninja_session=1` (middleware marker, not the JWT).
- `DASHBOARD_PREFIXES` omits `/calling-data` and `/locations*` — those pages render without middleware redirect (client still needs API cookies).

---

## 9. What was not established

- Live production DB schema drift vs migrations  
- Staging environment identity  
- Full Turbo test/build green on this machine  
- Mobile runtime against local API  
- Redis/BullMQ production behavior  
- Exact unique OpenAPI-style endpoint list (needs generator)
