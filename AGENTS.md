# AGENTS.md

## Project and architecture

PropNinja is a single-tenant real-estate channel-partner CRM covering leads, calling, visits, projects, WhatsApp, Meta, tracking, TCF, and incentives. Full HRMS and the separate property marketplace are outside scope. Keep marketplace code and deployments separate.

- Use pnpm exclusively and Turbo for orchestration. Keep `workspace:*` dependencies and the hoisted linker required by Expo SDK 53. Any linker change requires Expo compatibility review. Prefer package manifests when versions disagree.
- `apps/api` is the Hono/TypeScript REST API (port 3001). Mount routes in `apps/api/src/index.ts`, preserve auth middleware order, and keep business logic in API services and libraries. Extend existing modules before introducing packages.
- `apps/web` is the Next.js 15 App Router back office (port 3000), and `apps/mobile` is the Expo 53 field app. Mobile screens follow `.cursor/rules/11-mobile-rendering-stability.mdc`: no indefinite loading, no unauthorized scrolling, no blank screens, no navigator-level suspense, and `pnpm --filter @propninja/mobile test:stability` before an Android release. `packages/db` owns the PostgreSQL 16 Drizzle schema and migrations. Shared types and permissions live in `packages/types`, components in `packages/ui`, config in `packages/config`, and branding in `packages/brand`.
- Preserve `SINGLE_TENANT_ORG_ID` despite `org_id` columns. Preserve BullMQ when Redis is configured and in-process timers otherwise, including `SCHEDULER_MODE` ownership and `runExclusiveJob` locks.
- Start with [PROJECT_CONTEXT.md](docs/crm-development/PROJECT_CONTEXT.md). Before editing a module, consult its tracker, [BUSINESS_INVARIANTS.md](docs/crm-development/BUSINESS_INVARIANTS.md), and relevant existing audit notes only. Use [FEATURE_REGISTRY.md](docs/crm-development/FEATURE_REGISTRY.md) and audit registry IDs to find prior decisions. Audit references include `06_BUSINESS_RULES.md` and `24_*`, `27_*`, `29_*`, `30_*` under `docs/crm-audit/`. The [Phase 3C tracker](docs/crm-development/phase-3c/PROGRESS.md) and implementation report capture the recorded baseline. Check local diffs for later work before treating tracker entries as current.

## Local development

- Copy workspace `.env.example` files to local `.env` files as needed. API requires `DATABASE_URL` and `AUTH_JWT_SECRET` (at least 16 characters). DB requires `DATABASE_URL`. Web and mobile use `NEXT_PUBLIC_API_URL` and `EXPO_PUBLIC_API_URL`, respectively. Verify API targets before running either client. `ALLOW_DEMO_AUTH=true` is development-only.
- Use `pnpm dev`, `pnpm build`, `pnpm test`, and read-only `pnpm lint`. Scope commands where practical, for example `pnpm --filter @propninja/web dev` and `pnpm --filter @propninja/api test -- <pattern>`.
- Biome 1.9.4 uses `packages/config/biome.json`. Follow two-space indentation, 100-character lines, double quotes, semicolons, trailing commas, and sorted imports. Non-null assertions are allowed. Apply the checks and import sorting from `pnpm check` after adding imports. The root command rewrites files across the repo, so scope fixes to touched files when other changes are present. Use Biome for formatting and linting.
- Additional `AGENTS.md` files may provide module-specific guidance.

## Security and client contracts

- Enforce `admin`, `manager`, and `agent` permissions on the API. Use `packages/types/src/permissions.ts` and existing admin bypass helpers.
- Web uses `apiClient` with `credentials: "include"` and an HttpOnly JWT cookie. `propninja_session=1` is a middleware marker. Local storage may contain the `propninja_user` profile only. Mutating cookie-authenticated requests must send `X-Requested-With`. Preserve mobile Bearer auth with JWT in SecureStore.
- For web dashboard routes, update `DASHBOARD_PREFIXES` in `apps/web/src/lib/dashboard-paths.ts`, which includes `/locations*` and `/calling-data`. Align sidebar role gates with API permissions and reuse existing UI components and patterns.
- Preserve mobile native CallLog talk duration and `POST /api/calls/log` behavior. Keep `LeadRow.leadCode` and related mobile, web, and API contracts aligned.
- Keep secrets, tokens, credentials, and personal data out of logs, docs, rules, and commits. Document configuration variable names only.

## Database safety

- Never access production databases from agent sessions. Use confirmed isolated disposable databases and synthetic data for verification. Remote database operations require explicit approval and the applicable identity safeguards.
- Wipe and seed must fail closed at the execution boundary. Loopback alone is insufficient because of SSH tunnels. Require a disposable name ending in `_dev`, `_test`, or `_ci`, or explicitly listed in `DISPOSABLE_DATABASE_NAMES`. Require `ALLOW_DESTRUCTIVE_ON_DATABASE=<exact db name>` to match both the URL and live `current_database()`.
- Wipe also requires `CONFIRM_WIPE=yes` and `CONFIRM_WIPE_DATABASE=<exact db name>`. Flags never override cloud, staging, or production host blocks or `NODE_ENV=production`. Keep checks inside the scripts, including when called outside package scripts.
- Use `pnpm db:migrate` after pulling schema changes only when the task calls for migration and the isolated target is confirmed. The wipe/seed flags do not govern migrations. Use `pnpm db:seed` only when needed and the seed guard passes. Never edit an applied migration or introduce schema changes casually.

## Business rules and integrations

- Preserve lead allocation, assignment and round-robin, pipeline transitions and SLA behavior, attendance and tracking policy, and TCF, incentive and appraisal formulas. If a fix requires changing an invariant, document the conflict and obtain product approval.
- Calling reports combine CRM calls, calling-data calls, and lead-matched device logs only. Preserve talk-time formulas and phone last-10 / `phone_key` linking. Exclude personal dialer traffic.
- Existing integrations include Meta Lead Ads, WhatsApp Cloud/Blaster, Twilio SMS, Resend, R2, Expo push, Google Ads polling, Google Calendar, and portal webhooks. Preserve Meta and WhatsApp signature checks when secrets are configured. Exotel, WATI/Gupshup, and eSSL HRMS require a separately approved product decision.
- Keep agent verification isolated from live traffic and production-connected jobs. Live calls, WhatsApp, SMS, email, push, or webhooks require explicit approval. Tests must never send them.

## Accelerated implementation and verification

- Inspect the relevant files and tracker, then implement within scope. Reuse existing architecture, utilities, test infrastructure, and components. Batch related edits, parallelize independent work when safe, and fix routine issues without approval. Avoid repeated audits, completed-module analysis, generated files, build outputs, and caches. Continue through module completion.
- Add or update regression tests for authorized behavior fixes. Run targeted tests after relevant edits and broader regressions at module completion. Use bounded concurrency and avoid repeating unaffected passing suites. Preserve mandatory security and database integrity tests, keep assertions intact, and report actual results.
- Vitest covers API, web, types, and UI. Clear `DATABASE_URL` and `REDIS_URL` for pure API unit tests when possible. PostgreSQL integration tests require a confirmed live test database and skip when `DATABASE_URL` is unset. Types verification runs `vitest run && tsc --noEmit`, with fixtures aligned to Drizzle `Lead` and `User` fields. Mobile uses Jest and `tsc --noEmit` for affected screens and tests.
- Prioritize working software and keep one concise report per module. Record significant architecture decisions and update `docs/crm-development/CHANGELOG.md` and the phase `PROGRESS.md` at phase completion. Use `docs/crm-development/KNOWN_ISSUES.md` for pending management decisions. Keep updates brief. Summarize work completed, files changed, test results, blockers, commit SHA when applicable, and next-module readiness.

## Approval and release

- Obtain management approval for new CRM features, material schema or migration changes, business or security policy changes, auth, permission or scheduler redesigns, dependency upgrades, destructive operations, external paid integrations, and production releases. Routine decisions within approved scope can proceed.
- Push, merge, publish, and deploy only when explicitly authorized. API, DB, and Redis use Railway, web uses Vercel, and mobile uses EAS. See `DEPLOY.md`. Treat `railway:start` as production-sensitive because it runs migrations.
