/**
 * Customer enquiry time is distinct from CRM insertion and from later edits.
 *
 * Meta submissions already store the Graph `created_time` on `facebook_leads`.
 * A re-enquiry keeps the same CRM lead and adds another mirror row, so the
 * latest submission is the newest non-null `created_time` for that lead.
 * Manual leads have no mirror row and use the original `leads.created_at`.
 * `updated_at`, follow-up, assignment, and sync time are not part of this value.
 */
export const LATEST_ENQUIRY_AT_SQL = `COALESCE((
  SELECT fl.created_time
  FROM facebook_leads fl
  WHERE fl.lead_id = leads.id
    AND fl.created_time IS NOT NULL
  ORDER BY fl.created_time DESC, fl.ingested_at DESC, fl.id ASC
  LIMIT 1
), leads.created_at)`;

/** When the latest Meta enquiry landed in CRM. Manual leads use creation time. */
export const LATEST_CRM_RECEIVED_AT_SQL = `COALESCE((
  SELECT fl.ingested_at
  FROM facebook_leads fl
  WHERE fl.lead_id = leads.id
    AND fl.created_time IS NOT NULL
  ORDER BY fl.created_time DESC, fl.ingested_at DESC, fl.id ASC
  LIMIT 1
), leads.created_at)`;

export const LATEST_CAMPAIGN_NAME_SQL = `COALESCE((
  SELECT NULLIF(BTRIM(fl.campaign_name), '')
  FROM facebook_leads fl
  WHERE fl.lead_id = leads.id
  ORDER BY fl.created_time DESC NULLS LAST, fl.ingested_at DESC, fl.id ASC
  LIMIT 1
), NULLIF(BTRIM(leads.custom_fields->>'campaignName'), ''))`;
