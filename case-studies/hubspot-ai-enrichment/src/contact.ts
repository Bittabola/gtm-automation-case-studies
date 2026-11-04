/**
 * The Contact properties the four workflows read and write, and the shapes shared by every step.
 */

export type ContactProperty =
  | 'firstname'
  | 'lastname'
  | 'full_name'
  | 'email'
  | 'hs_email_domain'
  | 'company'
  | 'company_size__c'
  | 'industry_new'
  | 'target_vertical'
  | 'createdate';

/** HubSpot returns every property as a string. Absent, null and '' all mean "unknown". */
export type Contact = Readonly<Partial<Record<ContactProperty, string | null>>>;

/** HubSpot's "is known" filter. */
export function isKnown(value: string | null | undefined): value is string {
  return value !== undefined && value !== null && value !== '';
}

/** One "Edit record" step. An empty value clears the property. */
export interface PropertyChange {
  property: ContactProperty;
  value: string;
}

export const SUCCEEDED = 'Succeeded';

/**
 * What a workflow's agent step exposes to later steps: the run's final state plus the agent's
 * output fields. Fields are optional because a failed or empty run can omit any of them.
 */
export interface AgentRun<Output> {
  finalState: string;
  output: Partial<Output>;
}
