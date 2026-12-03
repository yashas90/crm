# 13 — Environment Safety Report

## Database (Phase 1A)

Disposable naming, destructive authorization, live identity checks, same-connection validation — **preserved**. No weakening.

### Residual risk

A loopback `DATABASE_URL` with a disposable-looking name could still be a tunnel/proxy to a remote database. **Documented residual risk** — not eliminated without network-identity attestation (out of scope).

## Mobile `EXPO_PUBLIC_ALLOW_PRODUCTION_API_IN_DEV`

| Context | Behavior |
|---------|----------|
| Interactive `__DEV__` Metro | Opt-in still allowed for deliberate local debugging |
| Automated tests (`NODE_ENV=test` / `JEST_WORKER_ID` / `VITEST`) | **Override ignored** — production URLs always refused |
| Release / EAS | Unchanged; no assert on release path without explicit URL checks in tests |

Prefer isolated API URLs in all automated runs. Complete environment isolation is **not** claimed while the interactive override remains for humans.
