# 12 — Privacy and Data Access Report

## Access

- GPS live/history/call-logs: **admin-only** API (preserved).
- Calling-data exports: **admin-only**.
- Agent calling lists: scoped to authenticated agent id.

## Logging

`logger.sanitizeMeta` redacts `phone`, `phoneNumber`, `email`, `token`, `password`, `secret`, `authorization`, `apiKey`, `cookie`, `rawBody`, etc.

## Non-goals

- No retention policy invention.
- No historical data deletion.
- No GPS collection frequency changes.
- Manager GPS access expansion requires management approval.

| Finding | Mark |
|---------|------|
| Sensitive fields in structured logs | **Confirmed and fixed** (redaction) |
| Unauth web shell for location pages | **Confirmed and fixed** |
| Retention effectiveness runtime | **Runtime unverified** |
