# 19 — Management Questionnaire

Answer only what cannot be read from the live CRM. Options include a **recommended default**.

## Lead ownership & allocation

1. **D-LEAD-04** Keep round-robin/rules as only allocator?  
   - A) Yes, forever default (**recommended**)  
   - B) Allow optional workload-aware mode  
   - C) Manager-only manual  
2. **D-LEAD-03** On duplicate phone: reject only / suggest merge / auto-merge? → **Suggest merge** recommended.  
3. **D-LEAD-08** Hot-lead first-response SLA (minutes) by source? Provide numbers or “keep current informal practice.”  
4. **D-LEAD-07** Confirm NA/lost recycle days (or point to current job settings as official).  
5. **D-LEAD-01** Is pipeline stage or lead status the primary sales language for agents?

## Calling

6. **D-CALL-02** Freeze talk-time formulas (ADR-004)? → **Yes** recommended.  
7. **D-CALL-05** Telephony path: native only / Exotel / hybrid? → **Hybrid** recommended if budget allows.  
8. **D-CALL-04** If recordings: retention days + customer consent required?

## Marketing

9. **D-MKT-01** Should CRM store Meta/Google spend for CPL? → **Yes** recommended.  
10. **D-MKT-02** Attribution: first-touch / last-touch / other?

## Communication

11. **D-COMM-03** Stay on Meta Cloud API or move BSP (WATI/Gupshup)? → **Stay** until ops pain proven.  
12. **D-COMM-01** Shared team WhatsApp inbox required in v1?  
13. **D-PLAT-01** Approve durable outbox schema before scaling blasts/automation? → **Yes** recommended.

## Site visits & sales

14. **D-SALE-01** What evidence credits an agent for a visit (GPS check-in, customer confirm, manager mark)?  
15. **D-SALE-03** Keep bookings as unit status or introduce booking records?  
16. **D-SALE-04** Who must approve a booking before incentive eligibility?

## Compensation & finance

17. **D-COMP-01** Freeze TCF/incentive formulas for next N releases? → **Freeze** recommended.  
18. **D-FIN-01** When is builder commission “earned” (booking / registration / payment)?  
19. **D-FIN-03** CRM as receivables tracker only vs full accounting? → **Tracker only** recommended.

## HR / roles

20. **D-HR-01** Full HRMS in CRM / attendance+export / buy external HRMS?  
21. **D-HR-02** Is eSSL/eTimeTrackLite mandatory source of attendance truth?  
22. **D-ROLE-01** Add DB roles for HR/Finance or use personas on admin/manager? → **Personas first** recommended.

## AI & platform

23. **D-AI-02** Any autonomous customer WhatsApp allowed? → **No; human approve** recommended.  
24. **D-PLAT-02** Authorize push to run Engineering Verification CI (standalone)? → **Yes** recommended for eng closure.  
25. **AUTH-007** Remove public register stub?  

## Explicitly not re-asked

Phone_key dedupe identity; three roles currently; single-tenant; marketplace separation; scheduler ownership model.
