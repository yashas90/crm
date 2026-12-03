# 01 — Repository Map

**Label:** VERIFIED unless marked ASSUMED  
**Evidence:** filesystem listing, `package.json`, `pnpm-workspace.yaml`, `CLAUDE.md`, `DEPLOY.md`

## Top-level layout

```
propninjacrm/                 # pnpm + Turbo monorepo
├── apps/
│   ├── api/                  # Hono REST API (port 3001)
│   ├── web/                  # Next.js 15 back-office (port 3000)
│   └── mobile/               # Expo SDK 53 field app (Android primary)
├── packages/
│   ├── db/                   # Drizzle schema + migrations + seed
│   ├── types/                # Shared TS types, permissions, call metrics
│   ├── ui/                   # Minimal shadcn-style React components
│   ├── brand/                # Color tokens (UNUSED by apps — VERIFIED)
│   └── config/               # Shared Biome / TS configs
├── scripts/                  # Ops / backfill / wipe / Meta diag (dangerous scripts present)
├── docs/                     # Pre-existing ops/security docs + this audit
├── .github/workflows/        # CI
├── Dockerfile                # API production image
├── railway.toml              # Railway API deploy config
├── render.yaml               # Alternate/legacy host config
└── DEPLOY.md                 # Human deployment procedures
```

## Applications

| App | Package name | Purpose | Runtime |
|-----|--------------|---------|---------|
| API | `@propninja/api` `0.0.14` | REST API, jobs, webhooks | Node ≥20, `tsx` |
| Web | `@propninja/web` | CRM back-office UI | Next.js 15.3.9 |
| Mobile | `@propninja/mobile` | Field agent app | Expo ~53 |

## Significant directories

| Path | Purpose |
|------|---------|
| `apps/api/src/routes/` | HTTP route modules (~47 non-test route files) |
| `apps/api/src/services/` | Domain business logic |
| `apps/api/src/jobs/` | Background schedulers |
| `apps/api/src/middleware/` | Auth, CSRF, rate limit, mobile version |
| `apps/api/src/lib/` | Cross-cutting helpers (Redis, env, call stats, Meta Graph) |
| `apps/web/src/app/` | Next App Router pages (~68 `page.tsx`) |
| `apps/web/src/components/` | Domain UI |
| `apps/web/src/hooks/` | React Query data hooks |
| `apps/mobile/src/screens/` | RN screens |
| `apps/mobile/src/navigation/` | Tab + stack navigators |
| `apps/mobile/plugins/` | Custom Expo config plugins (CallLog, tracking, dialer) |
| `packages/db/migrations/` | 73 SQL migrations |
| `packages/db/src/schema/` | Drizzle schema (92 tables; Phase 0.1) |
| `docs/` | Operational documentation (security, Meta, tracking) |

## Package manager / workspace

- **pnpm** `9.15.9` exclusively (`CLAUDE.md`: npm/yarn break linking)
- `pnpm-workspace.yaml` + `nodeLinker: hoisted` for Expo/Metro
- Turbo for `dev` / `build` / `lint` / `test`

## Git

- Remote: `https://github.com/yashas90/crm.git` (VERIFIED prior deploys)
- Default branch: `main`
- Many remote `cursor/*` feature branches (historical agent work)
- Local branches include `cursor/shared-call-metrics`, `feat/*`

## Missing repositories / services (ASSUMED gaps)

| Item | Notes |
|------|-------|
| Separate marketplace repo | Explicitly out of scope; not in this monorepo |
| Separate telephony PBX | No Exotel service package found |
| Dedicated HRMS service | Not present |
| Infrastructure-as-code beyond Railway/Vercel/EAS | Minimal |

## Dangerous scripts (do not run casually)

| Script | Risk |
|--------|------|
| `scripts/wipe-production-db.ts` | Destructive DB wipe |
| `pnpm db:wipe` | Same |
| Meta diag / backfill scripts | May hit live Graph/DB if env points to prod |

## Duplicate / unused

| Item | Status |
|------|--------|
| `@propninja/brand` | Present, unused by web/mobile |
| Dual shadcn UI (packages/ui + apps/web/components/ui) | VERIFIED duplication |
| `render.yaml` | Present alongside Railway (ASSUMED legacy) |
