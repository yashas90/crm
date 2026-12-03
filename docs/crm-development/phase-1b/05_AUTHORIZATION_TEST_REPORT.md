# 05 — Authorization Test Report

| Suite | Command | Result |
|-------|---------|--------|
| Web path prefixes | `pnpm --filter @propninja/web test -- src/lib/dashboard-paths.test.ts` | Pass (5) |
| Location routes | `pnpm --filter @propninja/api test -- src/routes/locationRoutes.test.ts` | Pass (13) |
| Contact pool authz | `pnpm --filter @propninja/api test -- src/routes/contactPoolAuthz.test.ts` | Pass (7) |
| Security audit (incl. locations) | Covered in API suite | Pass when DB available; skips without DB |

## Scenarios covered

- Unauthenticated API locations / admin calling → 401 (live app middleware)
- Agent/manager forbidden on location admin reads
- Admin allowed on location live/alerts
- Admin-only calling overview; agent-only agent routes
- Agent `my-contacts` scoped to `authUser.id`
- Exact + nested web dashboard path matching
- Public paths remain public

## Not claimed

Full browser E2E of middleware redirect (unit coverage of path matching + Next middleware wiring).
