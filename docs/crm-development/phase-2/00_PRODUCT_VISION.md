# 00 — PropNinja CRM 2.0 Product Vision

## Positioning

PropNinja CRM today is a **single-tenant real-estate channel partner CRM**: lead intake, calling ops, site visits, project/unit inventory, WhatsApp/Meta integrations, GPS tracking, and TCF/incentive compensation.

**CRM 2.0 vision:** evolve that system into an **internal business operating system** covering marketing → sales → booking → builder revenue → employee performance → (optional) HR/payroll → CEO intelligence — **without greenfield rewrite** and **without marketplace integration** (ADR-006).

## Non-negotiables (engineering + product)

| Constraint | Source |
|------------|--------|
| Retain stack (Hono, Next 15, Expo 53, PG/Drizzle, Redis/BullMQ) | ADR-001 |
| Single-tenant org constant | ADR-002 |
| Dual web cookie / mobile Bearer auth | ADR-003 |
| Calling reports = lead-matched talk only | ADR-004 |
| `SCHEDULER_MODE` + exclusive job locks | ADR-005 |
| Roles remain `admin` \| `manager` \| `agent` until approved expansion | BUSINESS_INVARIANTS |
| Phone last-10 / `phone_key` identity | BUSINESS_INVARIANTS |
| Assignment / round-robin semantics unchanged without approval | BUSINESS_INVARIANTS |
| No production deploy from planning phases | Phase 1C / deployment rules |

## Transformation principles

1. **Evidence over assumption** — prefer Phase 0–1C registry + runtime matrix over competitive CRM feature checklists.
2. **Reuse before invent** — extend `leads`, `project_units`, `call_*`, `site_visits`, TCF/incentive tables; avoid duplicate employee/customer/booking entities.
3. **Decide before build** — allocation, attribution, commission, attendance, payroll formulas require management input (see `16_BUSINESS_DECISION_REGISTER.md`).
4. **Automate carefully** — WhatsApp/email/push need durable idempotency (Phase 1C outbox deferred) before high-volume automation.
5. **Personas ≠ roles** — CEO/HR/Finance UX can be built on existing three roles + permissions until role model is formally expanded.

## Target lifecycle (business)

```
Campaign → Lead gen → Ingest → Allocate → Call/qualify → Recommend project
  → Follow-up → Site visit → Booking → Attribution → Builder commission
  → Revenue collection → Employee incentive → (Payroll) → Profitability → CEO intel
```

Current product coverage is **strong on left-middle** (leads/calls/visits/projects/comms/tracking/comp), **thin on finance/HRMS/AI/CEO command centre**, and **blocked on Exotel/recordings**.

## Success definition (product planning)

Phase 2 succeeds when management can approve or reject a sequenced roadmap with clear decisions, priorities, and dependency order — not when software ships.
