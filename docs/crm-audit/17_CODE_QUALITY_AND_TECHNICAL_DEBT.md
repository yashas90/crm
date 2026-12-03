# 17 — Code Quality and Technical Debt

## Strengths

- Consistent TypeScript monorepo
- Biome formatting
- Shared types/call metrics
- Service/route separation in API
- Substantial unit tests in API/mobile/web packages

## Debt

| Item | Impact |
|------|--------|
| Dual UI component libraries | Drift |
| Unused `@propninja/brand` | Confusion |
| Dual job schedulers | Correctness risk |
| Very large pages (Meta settings, lead detail) | Maintainability |
| Permission catalog vs actual checks | Dead permissions |
| Docs drift (demo auth, min app version) | Ops mistakes |
| CRLF noise on Windows | Dirty trees |
| Dangerous wipe scripts in repo | Prod safety |
| Single-tenant constant with multi-tenant schema | Future trap |

## Type safety

Generally strong Zod + TS. Some `sql.raw` and `any` escapes likely (**ASSUMED** spotty).

## Circular dependencies

Not fully analyzed; Turbo/package boundaries help. **ASSUMED** limited cycles within api services.
