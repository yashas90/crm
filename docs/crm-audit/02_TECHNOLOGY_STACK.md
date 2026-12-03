# 02 — Technology Stack

**All versions VERIFIED from package.json / lock / configs unless noted.**

## Runtime

| Layer | Technology | Version / notes |
|-------|------------|-----------------|
| Node | Node.js | `engines.node: >=20` |
| Package manager | pnpm | `9.15.9` |
| Monorepo | Turbo | `^2.5.4` |
| Language | TypeScript | `^5.8.3` |
| Lint/format | Biome | `^1.9.4` (no ESLint/Prettier) |

## Backend (`apps/api`)

| Concern | Technology |
|---------|------------|
| HTTP | Hono `^4.7.11` + `@hono/node-server` |
| Validation | Zod + `@hono/zod-validator` |
| ORM | Drizzle ORM `^0.44.2` |
| DB driver | `postgres` (via `@propninja/db`) |
| Auth | `jose` JWT + bcryptjs |
| Queue | BullMQ `^5.79.2` (optional Redis) |
| Cache/store | ioredis, node-cache |
| Object storage | AWS S3 SDK → Cloudflare R2 |
| Email | Resend API / nodemailer |
| Observability | Sentry Node |
| Push | expo-server-sdk |
| PDF | pdfkit |

## Database

| Item | Value |
|------|-------|
| Engine | PostgreSQL 16 (DEPLOY.md / CLAUDE.md) |
| Schema | Drizzle in `packages/db` |
| Migrations | 73 SQL files |
| Tenancy | Single-tenant constant UUID (schema multi-tenant shaped) |

## Web (`apps/web`)

| Concern | Technology |
|---------|------------|
| Framework | Next.js `15.3.9` (App Router) |
| UI | React 18, Tailwind 3.4, shadcn-style |
| Data | TanStack React Query 5 |
| Forms | react-hook-form + Zod |
| Charts | Recharts |
| Calendar | react-big-calendar |
| E2E | Playwright (present) |
| Unit | Vitest + Testing Library |
| Observability | Sentry Next.js |

## Mobile (`apps/mobile`)

| Concern | Technology |
|---------|------------|
| Framework | Expo `~53.0.11` |
| Nav | React Navigation 7 |
| Data | TanStack React Query 5 |
| Native | Call log plugin, bulletproof tracking, dialer queries |
| Location | expo-location + background fetch/task manager |
| Tests | Jest + Maestro flows |
| Build | EAS + local Gradle assemble |

## Infrastructure (from DEPLOY.md + configs)

| Component | Host |
|-----------|------|
| API + Postgres + Redis | Railway (`propninja-crm-mumbai` / service `crm`) |
| Web | Vercel project `crm-api` → `www.ninjamarketing.in` |
| Mobile | Expo EAS (Android APK also local) |
| Files | Cloudflare R2 |

## Explicitly NOT found

| Technology | Status |
|------------|--------|
| Exotel | NOT IMPLEMENTED |
| WATI / Gupshup | NOT IMPLEMENTED (Meta Cloud API / Twilio instead) |
| GraphQL | NOT IMPLEMENTED (REST only) |
| Prisma / MongoDB | NOT USED |
| eSSL / biometric HRMS | NOT IMPLEMENTED |
| Kubernetes manifests | NOT FOUND |
