# 18 — Testing and Build Report

## Policy this phase

Safe isolated unit tests were **not** re-executed as a full monorepo gate in this Phase 0 session (time box + avoid accidental env side effects). Prior operational sessions ran targeted Vitest/Jest suites successfully for call-metrics modules.

## Test infrastructure (VERIFIED present)

| Package | Runner | Notes |
|---------|--------|-------|
| `@propninja/api` | Vitest | Integration tests skip without `DATABASE_URL` |
| `@propninja/web` | Vitest + Playwright e2e script | |
| `@propninja/mobile` | Jest + Maestro | |
| `@propninja/types`, `ui`, `db` | Vitest / tests present | |

## Commands (for future approved runs)

```bash
pnpm lint
pnpm test
pnpm --filter @propninja/api test
pnpm check:ci   # sets fake NEXT_PUBLIC_API_URL; still heavy
```

**Do not** run `db:wipe`, Meta diag against prod, or load tests without approval.

## This session

| Action | Result |
|--------|--------|
| Full turbo test | NOT RUN |
| Full build | NOT RUN |
| Playwright | NOT RUN |
| Lint whole repo | NOT RUN (Biome known to warn on array index keys) |

## Known from prior work (historical, not re-verified)

Call metrics / phone resolve / callLogNative unit tests were green around 2026-11-25.

## Blockers

- CI secrets / DB for integration
- Maestro needs device
- Playwright needs web+api up
