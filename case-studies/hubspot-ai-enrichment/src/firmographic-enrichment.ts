/**
 * Workflow 3: Firmographic Enrichment. Fills Company Size, then Industry, for recent Contacts
 * whose company is known. Two agents run in sequence, and each one runs only when its field
 * still needs a value.
 */

import { SUCCEEDED, isKnown, type AgentRun, type Contact, type PropertyChange } from './contact.ts';
import { COMPANY_SIZES, INDUSTRIES, matchLabel } from './taxonomies.ts';

export interface CompanySizeAgentOutput {
  textResponse: string;
}

/**
 * The Industry Agent returns a structured classification next to its free text. Routing reads
 * the structured field only; the evidence note is for humans reviewing the run.
 */
export interface IndustryAgentOutput {
  primaryIndustryClassification: string;
  supportingEvidenceNote: string;
  textResponse: string;
}

export interface FirmographicAgents {
  companySize(): Promise<AgentRun<CompanySizeAgentOutput>>;
  industry(): Promise<AgentRun<IndustryAgentOutput>>;
}

export interface FirmographicResult {
  changes: PropertyChange[];
  agentsRun: ('companySize' | 'industry')[];
}

const ENROLLMENT_WINDOW_DAYS = 90;
const DAY_MS = 86_400_000;

/** "Other" counts as missing, so a catch-all value gets a second, researched classification. */
function needsIndustry(contact: Contact): boolean {
  return !isKnown(contact.industry_new) || contact.industry_new === 'Other';
}

/** HubSpot's "less than N days ago". Shortcut: elapsed days, not portal-timezone calendar days. */
function createdWithinWindow(createdate: string | null | undefined, now: Date): boolean {
  if (!isKnown(createdate)) return false;
  const created = new Date(createdate).getTime();
  const nowMs = now.getTime();
  return Number.isFinite(created) && created > nowMs - ENROLLMENT_WINDOW_DAYS * DAY_MS && created <= nowMs;
}

export function enrollsInFirmographicEnrichment(contact: Contact, now: Date): boolean {
  return (
    isKnown(contact.company) &&
    createdWithinWindow(contact.createdate, now) &&
    (!isKnown(contact.company_size__c) || needsIndustry(contact))
  );
}

/**
 * Company Size first, when it is missing. A matched range is written; a failed run, '' or an
 * unmatched answer writes nothing. Either way the run goes on, because the Industry agent
 * doesn't depend on the size result.
 * Then Industry, when it is missing or "Other": a successful run with a matched label writes it.
 */
export async function runFirmographicEnrichment(contact: Contact, agents: FirmographicAgents): Promise<FirmographicResult> {
  const result: FirmographicResult = { changes: [], agentsRun: [] };

  if (!isKnown(contact.company_size__c)) {
    result.agentsRun.push('companySize');
    const size = await agents.companySize();
    const range = size.finalState === SUCCEEDED ? matchLabel(COMPANY_SIZES, size.output.textResponse) : undefined;
    if (range) result.changes.push({ property: 'company_size__c', value: range });
  }

  if (!needsIndustry(contact)) return result;

  result.agentsRun.push('industry');
  const industry = await agents.industry();
  const label = industry.finalState === SUCCEEDED ? matchLabel(INDUSTRIES, industry.output.primaryIndustryClassification) : undefined;
  if (label) result.changes.push({ property: 'industry_new', value: label });
  return result;
}
