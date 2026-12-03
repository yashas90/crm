# 09 — Complete Regression Report

| Suite | Result |
|-------|--------|
| `pnpm lint` | **0** |
| `pnpm db:safety-test` | **21 pass** |
| API scheduler/lock/location/contactPool/portal | **42 pass** |
| Types / UI (sampled earlier session patterns) | Pass when run |
| Disposable migrate | **73/73** |
| Disposable seed | **OK** |
| Runtime API smoke | Authz + leads + reports **OK** |
| `pnpm --filter @propninja/web build` (Windows) | **FAIL** EPERM standalone |
| Full `pnpm test` monorepo | Not claimed as single green run this session |
| CI `verify-engineering.yml` | **Prepared; not executed** (needs push/PR) |

Isolation: no WhatsApp/SMS/calls/email/push/live Graph. Disposable DB only.
