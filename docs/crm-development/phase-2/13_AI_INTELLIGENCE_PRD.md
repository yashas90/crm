# 13 — AI Intelligence PRD

## Principle

AI only where measurable business value + privacy controls exist. **No autonomous customer messaging** without approval.

## Capability evaluation

| Capability | Objective | Inputs | Output | Human approval | Accuracy | Privacy | Failure | Provider | Cost drivers | Complexity |
|------------|-----------|--------|--------|----------------|----------|---------|---------|----------|--------------|------------|
| Lead intent scoring | Prioritize dials | Lead fields, activities, source | Score + reasons | Override allowed | Conversion lift A/B | PII minimize | Fall back to LEAD-009 | Self/LLM | Tokens + storage | Med |
| Requirement extraction | Faster qualify | Notes, WA, call text | Structured prefs | Agent edit | Field fill rate | Transcript retention | Empty extract | LLM | Tokens | Med |
| Call transcription | Coaching / search | Recordings (needs CALL-007) | Text | N/A review | WER sample | Consent/retention | Mark failed | STT vendor | Audio minutes | High |
| Call summaries | Save manager time | Transcript | Bullets + disposition suggest | Agent confirm | Manager rating | Same | Skip summary | LLM | Tokens | Med |
| Follow-up recommendations | Reduce missed SLA | Tasks, last contact | Next action + time | Agent accept | Completion rate | — | Hide suggestions | Rules+LLM | Low–Med | Med |
| Sales coaching | Quality | Transcripts + outcomes | Coaching tips | Manager | Scorecard delta | Sensitive | Offline mode | LLM | Tokens | High |
| Conversation QA | Compliance | Transcripts | Flags | Manager | Precision/recall | — | Queue manual | LLM | Tokens | High |
| Project recommendations | Match inventory | Prefs + projects | Ranked projects | Agent | Visit/book rate | — | Manual browse | Rules+ML | Low | Med |
| Response assistance | Faster WA/email | Thread + templates | Draft | **Mandatory send approval** | Edit distance | Consent | Template-only | LLM | Tokens | Med |
| Forecasting | Planning | Historical funnel | Forecast range | CEO interpret | MAPE | Aggregate | Hide widget | Stats/ML | Compute | Med |
| Conversion prediction | Focus effort | Lead features | Prob | Informational | Calibration | — | Hide | ML | Train | Med |
| Productivity insights | Manager 1:1 | Reports | Narrative | Manager | Usefulness survey | Aggregate | Static KPIs | LLM | Tokens | Low |
| Management summaries | Daily brief | KPI APIs | Paragraph | Read-only | Factuality check | Aggregate | Link to reports | LLM | Tokens | Low |

## Sequencing

1. Rules-based scoring/recommendations (extend existing).  
2. Transcription only after Exotel/recordings + consent.  
3. Generative customer-facing drafts last.

## Strategy

NEW FEATURE module; depends on CALL-007/008, outbox, privacy decisions D-AI-*.
