# 09 — Complete Regression Report

| Suite | Result |
|-------|--------|
| `pnpm lint` | **exit 0** (warnings only; turbo cache hit, 7/7 packages) |
| Advisory lock unit + disposable integration | **1 unit pass; 2 integration pass** on `propninja_phase1c_test` |
| Scheduler + job lock unit | **12 pass** |
| `@propninja/db` and `@propninja/api` `tsc --noEmit` | **exit 0** |
| Repeat migrate on disposable DB | **exit 0**, journal stayed 73 |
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
