# 16 — Complete Regression Report

Recorded on Windows workstation during Phase 1B implementation.

| Check | Command | Exit | Notes |
|-------|---------|------|-------|
| Types tsc+tests | `pnpm --filter @propninja/types test` | 0 | 68 tests |
| UI tests | `pnpm --filter @propninja/ui test` | 0 | 4 tests |
| API tsc | `pnpm --filter @propninja/api exec tsc --noEmit` | 0 | |
| API Phase 1B unit subset | vitest scheduler/lock/logger/location/contactPool/followup | 0 | 32 tests |
| Web dashboard paths | vitest `dashboard-paths.test.ts` | 0 | 5 tests |
| Web tsc | `pnpm --filter @propninja/web exec tsc --noEmit` | 0 | |
| DB tsc | `pnpm --filter @propninja/db exec tsc --noEmit` | 0 | |
| Mobile apiBaseUrl | jest `apiBaseUrl` | 0 | 5 tests |
| Full monorepo lint | `pnpm lint` | **1** | Widespread CRLF (`␍`) + pre-existing format drift; **engineering blocker** |
| Web production build | `pnpm --filter @propninja/web build` | **1** | SSG OK; standalone symlink **EPERM** |
| Biome on Phase 1B touched sources | `biome check` selected files | 0 | |

## Comparison to Phase 1A

Previously passing TypeScript package checks remain passing. Full lint remains blocked by CRLF (same class as Phase 1A). Security unit suites added and green.

## Isolation

No WhatsApp/SMS/calls/email/push/live imports triggered. No production DB access. No secrets committed.
