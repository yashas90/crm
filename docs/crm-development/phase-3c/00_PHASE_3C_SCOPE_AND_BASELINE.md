# Phase 3C.1 scope and baseline

Classification for this folder: **PHASE 3C HYBRID ARCHITECTURE FINALIZED — PROVIDER CAPABILITY VERIFICATION REQUIRED**

D-3C-01 through D-3C-07 are approved in `17_APPROVED_MANAGEMENT_DECISIONS.md`. The block is that no current call writer can prove an outbound attempt.

This folder is architecture planning. It does not implement a timer, a job, a table, an API route, or a screen.

## Accepted Phase 3B baseline

| Item | Value |
|------|--------|
| Acceptance commit | `133c047e9f5a49724cc310736ce051b57e63060b` |
| Reconciliation commit | `f9b4c65c2c50e0b6db280627f692dcf7c5ce33ab` |
| Reconciliation parent | `ccfb858ce1fa625e0d2ccf3bd78a07016248c789` |
| Migration candidate | `839fda2db57bdf741877328ad03cf94d9bb1f2b6` |
| Planning branch | `phase-3c-lead-escalation` |
| Starting SHA of this branch | `133c047e9f5a49724cc310736ce051b57e63060b` |

`f9b4c65` and the Phase 3B implementation commit `0b337e5` are ancestors of this branch. Phase 3B is conditionally accepted for local development. That acceptance is not production acceptance.

## Approved business requirements

These are already approved. This plan does not ask for them again.

- Threshold: 30 configured working minutes.
- Non-working minutes do not accumulate.
- A verified contact attempt stops the timer.
- Reassignment starts a new 30-minute timer.
- The responsible manager receives an internal CRM notification.
- No customer message, no external push, no WhatsApp, SMS, or email notification, and no automatic reassignment.
- Existing first-contact inactivity SLA, round-robin, duplicate 409, assignment permissions, manager visibility, assignment history, and Phase 3B next-action enforcement stay as they are.
- Reuse `leads.assignment_episode_id`.

The contact-event list in `docs/crm-development/phase-3/09_PHASE_3C_ESCALATION_POLICY_PROPOSAL.md` is not an approval. D-LEAD-08 still requires a decision on which stored events count.

## What this phase does not do

No schema edit, no migration 0074, no SQL execution, no scheduler change, no product source change, no production access, no push, and no merge.
