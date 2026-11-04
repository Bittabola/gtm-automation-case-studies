/**
 * Output fields of the LLM extraction step, and where each one lands in Salesforce.
 *
 * Field API names are the deployed custom fields, except the attribution field,
 * whose name contained the company name and is generalised here.
 */

export const EXTRACTION_FIELDS = [
  'sf_prospect_painpoints',
  'sf_decision_criteria',
  'sf_why_will_we_win_or_lose',
  'sf_business_implication',
  'sf_prospects_key_metrics',
  'sf_pricing_notes',
  'sf_signing_process_notes',
  'sf_call_notes',
  'sf_how_did_you_hear',
] as const;

export type ExtractionField = (typeof EXTRACTION_FIELDS)[number];

/** What the LLM step returns. Every field is optional: the model may leave any of them empty. */
export type Extraction = Partial<Record<ExtractionField, string>>;

/** Lead and Contact share one field layout and receive all nine fields on every call. */
export const LEAD_CONTACT_FIELD_MAP: Readonly<Record<ExtractionField, string>> = {
  sf_prospect_painpoints: 'Prospect_Painpoints__c',
  sf_decision_criteria: 'Decision_Criteria__c',
  sf_why_will_we_win_or_lose: 'Why_will_we_win_Why_will_we_lose__c',
  sf_business_implication: 'Business_Implication__c',
  sf_prospects_key_metrics: 'Prospect_s_Key_Metrics__c',
  sf_pricing_notes: 'Pricing_Notes__c',
  sf_signing_process_notes: 'Signing_Process_Notes__c',
  sf_call_notes: 'Call_Notes__c',
  sf_how_did_you_hear: 'How_did_you_hear_about_us__c',
};

/**
 * The Opportunity receives the seven MEDDPICC narrative fields only, under its own API names.
 * Full call notes and attribution stay on the person record.
 */
export const OPPORTUNITY_FIELD_MAP: Readonly<Partial<Record<ExtractionField, string>>> = {
  sf_prospect_painpoints: 'Prospect_Painpoints__c',
  sf_decision_criteria: 'Decision_Criteria_Notes__c',
  sf_prospects_key_metrics: 'Prospect_s_Key_Metrics__c',
  sf_business_implication: 'Business_Implication_Notes__c',
  sf_pricing_notes: 'Pricing_Notes__c',
  sf_signing_process_notes: 'Signing_Process_Notes__c',
  sf_why_will_we_win_or_lose: 'Why_will_we_win_Why_will_we_lose__c',
};

/**
 * A dated copy of the latest call's notes on the Opportunity. Overwritten on every call, so the
 * MEDDPICC fields can keep their rep-wins rule and still never go stale.
 */
export const OPPORTUNITY_LATEST_CALL_FIELD = 'Latest_Call_Notes__c';

/** Salesforce's default Long Text Area length. Set it to the deployed fields' length. */
export const FIELD_MAX_CHARS = 32_768;

export const FIELD_TRUNCATION_MARKER = '\n...[truncated]';

/** Fit a value into a text field, marking the cut, so an oversized LLM answer can't fail the update. */
export function capLength(value: string, max: number = FIELD_MAX_CHARS): string {
  if (value.length <= max) return value;
  return value.slice(0, max - FIELD_TRUNCATION_MARKER.length) + FIELD_TRUNCATION_MARKER;
}
