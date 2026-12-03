# 06 — Communication Automation PRD

## Current

| Channel | IDs | Surface |
|---------|-----|---------|
| WhatsApp templates + send | COMM-001 | Web inbox, mobile WA home |
| WhatsApp Blaster | COMM-002 | Campaigns + job + exclusive lock (1B) |
| SMS Twilio | COMM-003 | API |
| Email Resend | COMM-004 | API + logs |
| Message templates | COMM-005 | Settings |
| WATI/Gupshup | COMM-006 | MISSING |
| Google Calendar | COMM-007 | Visit adjacency |

History tables: `whatsapp_messages`, blast messages, email logs, notifications.

## Retain vs extend

**Retain** Meta Cloud API / current WA stack unless BSP (WATI/Gupshup) proves operational necessity (template ops, multi-number, pricing) — **D-COMM-03**.

## Proposed automations (gated)

Welcome, follow-up reminders, visit invite/confirm/reschedule/cancel, brochure share, price updates, booking nurture, shared inbox assignment, opt-out/consent.

## Preconditions (engineering)

Phase 1C durable outbox decision: **automation expansion blocked** for at-most-once UX until outbox/queue row hardening approved. Locks ≠ idempotent external sends.

## AI-assisted replies

Human-in-the-loop only until D-AI-02. No autonomous customer WA without approval.

## Strategy

IMPROVE COMM-001/002/004; CONSOLIDATE template UX; INVESTIGATE BSP; NEW shared inbox + consent centre.
