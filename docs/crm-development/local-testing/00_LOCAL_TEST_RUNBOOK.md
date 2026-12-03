# Local disposable test runbook

The isolated CRM test stack uses a new PostgreSQL 18 cluster. The existing PostgreSQL 17 and PostgreSQL 18 Windows services are not part of that stack and are not modified by these commands.

This runbook does not contain passwords or connection strings.

## Architecture

| Item | Value |
| --- | --- |
| Binaries | `C:\Program Files\PostgreSQL\18\bin` |
| Data directory | `D:\Development\PostgreSQL\CRM-Test\data` |
| Log directory | `D:\Development\PostgreSQL\CRM-Test\logs` |
| Listen address | `127.0.0.1` only |
| Port | `5434` |
| Cluster administrator | `propninja_test_admin` on this cluster only |
| Application role | `propninja_test_runner` |
| Disposable database | `propninja_phase3a_test` |
| Authentication | SCRAM-SHA-256 |
| Encoding | UTF-8, builtin collation `C.UTF-8` |
| API | `http://127.0.0.1:3012` |
| Web | `http://127.0.0.1:3010` |

The cluster is started with `pg_ctl` as the current non-elevated Windows user. It is not a Windows service. Do not register one without a separate approval.

Existing instances, left unchanged:

- PostgreSQL 18.4 service `postgresql-x64-18`, port 5432, data directory `C:\Program Files\PostgreSQL\18\data`
- PostgreSQL 17 service `postgresql-x64-17`, port 5433
- Application role `user` on port 5432, which cannot create databases
- Existing `pg_hba.conf` files and passwords

`propninja` does not exist in the new cluster. The test role cannot connect to the new cluster's `postgres` database.

## Credential handling

Initialization generates three secret files under `D:\Development\PostgreSQL\CRM-Test\secrets\`:

- `admin.pwd` for `propninja_test_admin`
- `runner.pwd` for `propninja_test_runner`
- `jwt.secret` for the isolated API

The directory ACL grants access to the current user and `SYSTEM` only. The gitignored application file is `apps/api/.env.phase3a.local`. `.gitignore` already ignores `.env*`. Do not print these files, commit them, or paste them into chat.

The existing development seed password remains the `DEV_PASSWORD` constant in `packages/db/src/seed.ts`. It is only valid for the synthetic users in the disposable database.

## Safety rules

- Do not grant `SUPERUSER`, `CREATEDB`, or `CREATEROLE` to `propninja_test_runner` or to the existing application role `user`.
- Do not point `DATABASE_URL` at the database named `propninja`.
- Do not edit an existing PostgreSQL data directory or `pg_hba.conf`.
- Do not use trust authentication.
- Do not stop `postgresql-x64-17` or `postgresql-x64-18`.
- `pnpm db:seed` still runs `scripts/assert-safe-database-target.mjs`. `propninja_phase3a_test` matches the existing `*_test` rule. `ALLOW_DESTRUCTIVE_ON_DATABASE` must equal that name. The guard accepts loopback port 5434 without a bypass.
- Leave Meta, WhatsApp, Twilio, email, Google, and storage credentials unset in the isolated env file.
- `SCHEDULER_MODE=disabled` and `ALLOW_DEMO_AUTH=false`.
- The API process must set `DOTENV_CONFIG_PATH` to `apps/api/.env.phase3a.local` so startup does not load `apps/api/.env`.
- Web must be started with `NEXT_PUBLIC_API_URL=http://127.0.0.1:3012`. The web config falls back to the production API origin when that variable is empty.

## One-time cluster creation

The cluster was initialized with PostgreSQL 18 `initdb` using `--auth=scram-sha-256`, `--encoding=UTF8`, and `--locale-provider=builtin --builtin-locale=C.UTF-8`. The password was supplied through `--pwfile`, not a command-line argument.

The local initializer is `D:\Development\PostgreSQL\CRM-Test\bootstrap-cluster.ps1`. It refuses to overwrite a data directory that already contains files and is not this cluster. Do not run `initdb` again against `D:\Development\PostgreSQL\CRM-Test\data`.

If that directory is empty and the secrets do not exist yet, rerun:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "D:\Development\PostgreSQL\CRM-Test\bootstrap-cluster.ps1"
```

## Daily commands

From the repository root:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\local-testing\start-postgres.ps1"
powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\local-testing\status-postgres.ps1"
powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\local-testing\start-api.ps1"
powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\local-testing\start-web.ps1"
```

Start API and web in separate terminals. The start scripts check the data directory, port, and listener address before doing anything. `stop-apps.ps1` stops only listeners on ports 3012 and 3010 whose command lines belong to this API or web app. `stop-postgres.ps1` stops only the test cluster after `postmaster.pid` matches `D:\Development\PostgreSQL\CRM-Test\data`.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\local-testing\stop-apps.ps1"
powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\local-testing\stop-postgres.ps1"
```

There is no script that drops the database.

## Migrate and seed

Load `apps/api/.env.phase3a.local` into the process, then set:

```powershell
$env:ALLOW_DESTRUCTIVE_ON_DATABASE = "propninja_phase3a_test"
$env:DOTENV_CONFIG_PATH = (Resolve-Path "apps\api\.env.phase3a.local").Path
pnpm --filter @propninja/db db:migrate
pnpm db:seed
```

Do not run `db:generate` and do not edit historical migrations.

The seed applied on this cluster created:

| Fixture | Count |
| --- | --- |
| Migrations | 73 |
| Organizations | 1 |
| Users | 1 admin, 1 manager, 3 agents |
| Projects | 6 |
| Leads | 100 |
| Lead notes | 15 |
| Leads with a next follow-up | 25 |
| Follow-up tasks | 1, plus 1 site-visit task |
| Call records | 300 |
| Lead activities | 300 |
| Site visits from the seed | 0 |

There is no teams table in the current schema, and the seed does not create one. Synthetic site visits are created through `POST /api/site-visits` after login. One synthetic visit was created that way. WhatsApp was not configured, so the API prepared a local link and did not call the provider.

Seeded accounts:

- `admin@propninja.local`
- `manager@demo.propninja`
- `agent1@demo.propninja`

## Verification recorded for this cluster

- Health: `GET http://127.0.0.1:3012/health` returned status `ok` and `db: ok`.
- Scheduler log: `SCHEDULER_MODE=disabled` and background schedulers disabled.
- Real logins for admin, manager, and agent succeeded. Demo auth was not used.
- Lead list and lead detail returned synthetic rows. Detail included notes.
- Upcoming follow-ups and recent activities returned rows.
- Creating a lead with an existing phone returned `409 LEAD_DUPLICATE_PHONE`.
- The admin response included `details.existingLeadId`. The agent response for a lead assigned to someone else did not.

Signed-in browser verification of the isolated web process is recorded in `01_WEB_RUNTIME_STABILIZATION.md`.

## Tests

`scripts/local-testing/run-tests.ps1` removes `DATABASE_URL` and `REDIS_URL` before `pnpm --filter @propninja/api test`, so unit tests do not open the disposable database or the existing one.

Do not run a benchmark against `propninja`. A future benchmark belongs on `propninja_phase3a_test` only.

## Mobile

For a local Expo session, set only:

```powershell
$env:EXPO_PUBLIC_API_URL = "http://127.0.0.1:3012"
pnpm --filter @propninja/mobile start
```

Do not point this at a deployed API. An Android emulator reaches the desktop through `10.0.2.2` rather than `127.0.0.1`.

## Troubleshooting

- Port 5434 is owned by another process: do not stop a Windows PostgreSQL service. Run `status-postgres.ps1` and choose another port only if this data directory is not the listener.
- `permission denied for database postgres` for `propninja_test_runner` is expected.
- `pg_ctl` must use `-D D:\Development\PostgreSQL\CRM-Test\data`. Any other `-D` is the wrong cluster.
- The API listens on the application's existing `::` bind. The database does not. Do not open a firewall exception.
- Use `start-web.ps1` for the isolated web process. It refuses a second server on port 3010, sets a process-local 2048 MB heap, disables source maps, and uses a separate `.next-isolated` directory with the webpack filesystem cache off. Do not pass `--turbo`. Turbopack does not apply the webpack `extensionAlias` that resolves this repo's `.js` TypeScript imports. The measured failure and the working configuration are in `01_WEB_RUNTIME_STABILIZATION.md`.
- The isolated log is `D:\Development\PostgreSQL\CRM-Test\logs\web-dev.log`. It is outside the repository.
- If web loads the wrong API, confirm the start script printed `against http://127.0.0.1:3012`. An empty `NEXT_PUBLIC_API_URL` falls back to production.
- To remove the cluster later, stop it with `stop-postgres.ps1` and delete `D:\Development\PostgreSQL\CRM-Test` only under a separate request. Do not delete `C:\Program Files\PostgreSQL`.
