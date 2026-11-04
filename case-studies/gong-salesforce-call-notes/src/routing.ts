/**
 * The Zap's Filter and Paths steps as pure decisions.
 *
 * In production these are Zapier Filter/Paths conditions, not code. They are modelled here so
 * the branch behaviour (which record gets written, and how the Opportunity is found) can be
 * tested as a truth table.
 */

import { LEAD_CONTACT_FIELD_MAP, capLength, type Extraction, type ExtractionField } from './fields.ts';
import type { SalesforceRecord } from './merge-opportunity.ts';
import type { CrmRecordRef } from './prepare-call.ts';

/** The trigger fields the filters read, from Gong's call webhook as flattened by Zapier. */
export interface GongCallEvent {
  id: string;
  scope: string;
  primaryUserEmail: string;
  contactCrmIds: string | null | undefined;
}

export type IntakeDecision = 'process' | 'skip:no-crm-id' | 'skip:not-external' | 'skip:rep-not-enabled';

export type RecordAction = 'update_lead' | 'update_contact';

export interface RecordWrite {
  action: RecordAction;
  recordId: string;
  /** Lead/Contact field API name → LLM value. Overwrites on every call: the latest call wins. */
  fields: Record<string, string>;
}

/**
 * How to find the Opportunity to fill next:
 * - `id`: a converted Lead names it directly in `ConvertedOpportunityId`;
 * - `contact-role`: otherwise, query the Contact's open Opportunities (opportunityByContactRoleQuery).
 */
export type OpportunityLookup = { by: 'id'; opportunityId: string } | { by: 'contact-role'; contactId: string };

export interface RecordPlan {
  write: RecordWrite | null;
  /** null: stop after the person record. */
  opportunity: OpportunityLookup | null;
}

const CONTACT_ID = /^003[0-9A-Za-z]{12}([0-9A-Za-z]{3})?$/;
const OPPORTUNITY_ID = /^006[0-9A-Za-z]{12}([0-9A-Za-z]{3})?$/;

/**
 * Filter 1: external calls with at least one CRM record attached.
 * Filter 2: the call owner is one of the enabled reps. The list is a Zapier Table that sales
 * ops maintains, loaded at run time.
 * A skipped call ends the run silently, with no error.
 */
export function intakeDecision(call: GongCallEvent, enabledRepEmails: ReadonlySet<string>): IntakeDecision {
  if (call.contactCrmIds === null || call.contactCrmIds === undefined || String(call.contactCrmIds) === '') {
    return 'skip:no-crm-id';
  }
  if (String(call.scope).toLowerCase() !== 'external') return 'skip:not-external';
  if (!enabledRepEmails.has(String(call.primaryUserEmail).toLowerCase())) return 'skip:rep-not-enabled';
  return 'process';
}

/** Zapier's "is true" filter accepts booleans, 1, and the strings "true", "yes", "1". */
function isZapierTrue(value: unknown): boolean {
  return value === true || value === 1 || ['true', 'yes', '1'].includes(String(value).toLowerCase());
}

function personFields(extraction: Extraction): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const [key, apiName] of Object.entries(LEAD_CONTACT_FIELD_MAP) as [ExtractionField, string][]) {
    fields[apiName] = capLength(extraction[key] ?? '');
  }
  return fields;
}

/**
 * Paths after "Find Record in Salesforce":
 * - Path A: an unconverted Lead. Update the Lead; stop.
 * - Path B: a converted Lead, or a Contact. Update the Contact, then find its Opportunity:
 *   by the converted Lead's ConvertedOpportunityId when valid, else by the Contact's roles.
 * - No record found: neither path matches and the run ends.
 *
 * @param found the record returned by the search on `ref.crmObject` by `Id`, if any.
 */
export function planRecordUpdate(ref: CrmRecordRef, found: SalesforceRecord | undefined, extraction: Extraction): RecordPlan {
  if (!found) return { write: null, opportunity: null };

  const converted = isZapierTrue(found.IsConverted);

  if (!converted && ref.crmObject === 'Lead') {
    return {
      write: { action: 'update_lead', recordId: String(found.id ?? ''), fields: personFields(extraction) },
      opportunity: null,
    };
  }

  // One of the two IDs is always empty: crmContactId is set only for Contacts, and
  // ConvertedContactId exists only on converted Leads. Zapier renders a missing value as ''.
  const recordId = `${ref.crmContactId}${String(found.ConvertedContactId ?? '')}`;
  const convertedOpportunityId = String(found.ConvertedOpportunityId ?? '');

  let opportunity: OpportunityLookup | null = null;
  if (OPPORTUNITY_ID.test(convertedOpportunityId)) {
    opportunity = { by: 'id', opportunityId: convertedOpportunityId };
  } else if (CONTACT_ID.test(recordId)) {
    opportunity = { by: 'contact-role', contactId: recordId };
  }

  return { write: { action: 'update_contact', recordId, fields: personFields(extraction) }, opportunity };
}

/**
 * The Contact's most recently modified open Opportunity. The ID is format-checked before it goes
 * into the query, so a malformed value can't change the SOQL.
 */
export function opportunityByContactRoleQuery(contactId: string): string {
  if (!CONTACT_ID.test(contactId)) throw new Error(`Invalid Contact ID format: ${contactId}`);
  return (
    'SELECT OpportunityId FROM OpportunityContactRole ' +
    `WHERE ContactId = '${contactId}' AND Opportunity.IsClosed = false ` +
    'ORDER BY Opportunity.LastModifiedDate DESC LIMIT 1'
  );
}

/** The Opportunity ID from that query's rows, or null when the Contact has no open Opportunity. */
export function opportunityIdFromContactRoles(rows: readonly SalesforceRecord[]): string | null {
  const id = String(rows[0]?.OpportunityId ?? '');
  return OPPORTUNITY_ID.test(id) ? id : null;
}
