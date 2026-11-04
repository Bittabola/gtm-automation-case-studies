/**
 * The Zap's second Code step: decide what the Opportunity update writes.
 *
 * Policy: a non-blank value already on the Opportunity always wins in the MEDDPICC fields. The
 * LLM only fills gaps, so a rep's own notes are never overwritten by a model. The latest call's
 * notes go to their own field, which every call overwrites, so new information still lands.
 */

import {
  OPPORTUNITY_FIELD_MAP,
  OPPORTUNITY_LATEST_CALL_FIELD,
  capLength,
  type Extraction,
  type ExtractionField,
} from './fields.ts';

export type SalesforceRecord = Readonly<Record<string, unknown>>;

export interface OpportunityUpdate {
  opportunityId: string;
  /** Opportunity field API name → value to write. Fields blank on both sides are written as ''. */
  fields: Record<string, string>;
}

/** Call metadata from Gong's `/v2/calls/extensive` (`metaData.started`, ISO 8601). */
export interface CallInfo {
  startedAt?: string | null;
}

const OPPORTUNITY_ID = /^006[a-zA-Z0-9]{12}([a-zA-Z0-9]{3})?$/;

function isNonBlank(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

/** Existing value first, then the LLM's, else empty. */
export function mergeField(existing: unknown, ai: unknown): string {
  if (isNonBlank(existing)) return existing;
  if (isNonBlank(ai)) return capLength(ai);
  return '';
}

/** `Call 2026-10-14:` header plus the notes. The date is left out when Gong didn't return one. */
export function latestCallNotes(notes: string, call: CallInfo): string {
  const started = call.startedAt ? new Date(call.startedAt) : null;
  const date = started && Number.isFinite(started.getTime()) ? ` ${started.toISOString().slice(0, 10)}` : '';
  return capLength(`Call${date}:\n${notes.trim()}`);
}

/**
 * @param opportunity the Opportunity fetched by ID. Zapier exposes the record ID as `id`.
 * @param extraction the LLM step's output.
 */
export function mergeOpportunityFields(
  opportunity: SalesforceRecord,
  extraction: Extraction,
  call: CallInfo = {},
): OpportunityUpdate {
  const opportunityId = String(opportunity.id ?? '');
  if (!OPPORTUNITY_ID.test(opportunityId)) {
    throw new Error(`Invalid Opportunity ID format: ${opportunityId}`);
  }

  const fields: Record<string, string> = {};
  for (const [key, apiName] of Object.entries(OPPORTUNITY_FIELD_MAP) as [ExtractionField, string][]) {
    fields[apiName] = mergeField(opportunity[apiName], extraction[key]);
  }
  // A call with no notes leaves the previous call's notes in place rather than blanking them.
  if (isNonBlank(extraction.sf_call_notes)) {
    fields[OPPORTUNITY_LATEST_CALL_FIELD] = latestCallNotes(extraction.sf_call_notes, call);
  }
  return { opportunityId, fields };
}
