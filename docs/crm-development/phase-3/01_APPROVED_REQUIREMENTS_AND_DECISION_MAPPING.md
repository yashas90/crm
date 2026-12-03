# Approved requirements and decision mapping

Canonical rows live in `phase-2/16_BUSINESS_DECISION_REGISTER.md` and `product-roadmap/APPROVED_BUSINESS_DECISIONS.md`.

| ID | Original question | Existing behavior | Previous recommendation | Approved ruling | Implementation impact | Remaining details | Schema | Further approval |
|----|-------------------|-------------------|-------------------------|-----------------|----------------------|-------------------|--------|------------------|
| D-LEAD-01 | Status vs pipeline stage source of truth? | Both columns exist | Keep both, clearer UI | Keep both. `lead_status` is authoritative | No status alias. Reports stay on `lead_status` | None for the field split | No | No |
| D-LEAD-03 | Duplicate beyond 409 reject? | `phone_key` 409 | Suggest merge. Superseded | Keep rejection. No merge | 409 may add `details.existingLeadId` only when `canViewLead` | None | No | No |
| D-LEAD-04 | Allocation model? | Round-robin | Keep, with a workload flag that is not approved | Keep round-robin | Assignment code unchanged | Workload mode | No | Yes, before any workload allocator |
| D-LEAD-08 | Response SLA targets? | Existing SLA services | Hot leads under 15 minutes. Not approved | Keep the existing SLA. 30-minute escalation is an objective only | No timer change in 3A | Activity, working time, recipient, history | Likely, for durable dedupe | Yes, before 3C |

Other Phase 3 rulings that do not close a different decision ID:

- Mandatory follow-ups for active qualified leads, with exceptions. Status list and exception rules are not approved.
- Configurable daily and monthly targets, manual site-visit confirmation, and existing attribution. Not built here. D-SALE-01 stays open.
- Commission is per developer agreement. D-FIN-01 stays open. D-COMP-01 stays frozen.
- Meta WhatsApp stays. D-COMM-03 is approved. No new provider.
- Human-approved AI only. D-AI-02 is approved. Not built here.
- No deploy, marketplace, HRMS, payroll, or Exotel in this roadmap.
