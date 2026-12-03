# Development Workflow

## Package manager

Use **pnpm** exclusively.

## Common commands

```bash
pnpm --filter @propninja/api exec tsc --noEmit
pnpm --filter @propninja/web exec tsc --noEmit
pnpm --filter @propninja/mobile exec tsc --noEmit
pnpm --filter @propninja/types test
pnpm --filter @propninja/api test -- <pattern>
pnpm lint
pnpm db:safety-check          # classifies DATABASE_URL host (no secrets)
```

## Destructive DB ops

Use a disposable database name (`propninja_dev` / `_test` / `_ci`). Loopback alone is not enough.

```bash
# seed
ALLOW_DESTRUCTIVE_ON_DATABASE=propninja_dev pnpm db:seed

# wipe
CONFIRM_WIPE=yes CONFIRM_WIPE_DATABASE=propninja_dev \
  ALLOW_DESTRUCTIVE_ON_DATABASE=propninja_dev pnpm db:wipe

pnpm db:safety-check
pnpm db:safety-test
```

Cloud/staging hosts and `NODE_ENV=production` cannot be overridden. Do not run wipe/seed against production.

## Environment hygiene

1. Prefer local loopback `DATABASE_URL` and local `NEXT_PUBLIC_API_URL`.
2. Before starting mobile, confirm `EXPO_PUBLIC_API_URL` is not production unless intentional.
3. Run `pnpm db:safety-check` when unsure.
4. Never commit `.env` values.

## Before changing a module

1. Read `PROJECT_CONTEXT.md` + relevant `docs/crm-audit/` files.
2. Check feature ID in `FEATURE_REGISTRY.md` / audit `29_*`.
3. Respect business invariants.
4. Add regression tests for fixes.
5. Update `CHANGELOG.md` and phase `PROGRESS.md`.

## Branches

Phase work uses named branches (e.g. `phase-1a-engineering-baseline`). Do not force-push `main`. Do not push/merge unless asked.
