# 08 — Database Data Dictionary (Outline)

Full column-level dictionary would be thousands of lines; this is the **verified table catalog**. Schema source: `packages/db/src/schema/index.ts`.

## Core

| Table | Purpose |
|-------|---------|
| organizations | Tenant root |
| users | Staff; role text; hierarchy FKs |
| user_roles | Role catalog (lightly used) |
| leads | CRM leads; soft-delete; phone_key |
| projects | Project catalog; soft-delete |
| project_units | Unit inventory |
| booking_documents | Booking PDFs |
| call_records | CRM call logs |
| lead_activities | Timeline |
| tasks | Tasks |
| pipeline_stages | Configurable stages |
| email_logs | Email send log |
| ad_leads | Ad ingest dedupe |
| tcf_consents | Consent |

## Assignment / import

lead_assignment_rules, assignment_rule_state, lead_assignments, lead_import_batches, lead_import_batch_items, agent_targets

## Site visits

site_visits, site_visit_feedback, property_checkin_zones, visit_reminders

## Documents

documents, lead_document_shares, document_access_events

## Messaging

whatsapp_templates, whatsapp_messages, message_templates, whatsapp_blast_templates, whatsapp_campaigns, whatsapp_contacts, whatsapp_blast_messages, whatsapp_leads

## Tracking

agent_locations, agent_devices, tracking_settings, tracking_alerts, tracking_cleanup_runs, agent_call_logs, tracking_audit_logs

## Auth / security

token_blocklist, password_history, password_reset_tokens, login_events, auth_refresh_sessions, security_alerts, google_calendar_tokens

## Meta (Facebook)

facebook_tokens, facebook_businesses, facebook_accounts, facebook_pages, instagram_accounts, facebook_forms, facebook_pixels, facebook_webhooks, facebook_campaigns, facebook_adsets, facebook_ads, facebook_leads, facebook_events, facebook_logs, facebook_conversion_events, facebook_sync_history, facebook_errors, facebook_rate_limits

## Calling data pool

contact_pool, upload_batches, upload_invalid_rows, agent_data_requests, agent_calling_limits, agent_daily_limits, agent_calling_data, contact_call_logs, dnc_phones, contact_pool_settings

## Closures / incentives / leaderboard

transaction_closures, transaction_closure_shares, transaction_closure_events, incentive_profiles, incentive_disbursements, incentive_approvals, appraisal_approvals, salary_history, leaderboard_rank_snapshots, agent_badges, leaderboard_announcements

## Ops

notifications, audit_logs, integration_sync_state, portal_webhooks
