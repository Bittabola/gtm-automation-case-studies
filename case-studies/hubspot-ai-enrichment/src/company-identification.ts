/**
 * Workflow 2: Company Identification. Fills Company Name from the website behind the Contact's
 * email domain, so the lead form no longer has to ask for it.
 */

import { SUCCEEDED, isKnown, type AgentRun, type Contact, type PropertyChange } from './contact.ts';
import { FREE_EMAIL_DOMAINS } from './taxonomies.ts';

export interface CompanyAgentOutput {
  company_found: boolean;
  company_name: string;
}

/**
 * Enrolls Contacts with no company, a known email, a non-personal email domain, and no
 * submission of the newsletter form (subscribers are not sales leads).
 *
 * @param submittedFormIds every form the Contact has ever submitted. A partial history can't
 *   prove the negative condition, so callers must pass the full list.
 */
export function enrollsInCompanyIdentification(
  contact: Contact,
  submittedFormIds: readonly string[],
  newsletterFormId: string,
): boolean {
  const domain = contact.hs_email_domain?.trim().toLowerCase();
  return (
    !isKnown(contact.company) &&
    isKnown(contact.email) &&
    isKnown(domain) &&
    !FREE_EMAIL_DOMAINS.has(domain) &&
    !submittedFormIds.includes(newsletterFormId)
  );
}

/**
 * Write a name only from a successful run that reports a verified, non-empty result. Every other
 * outcome writes nothing: the field was empty at enrollment, and leaving it alone can't erase a
 * value a rep or form saved while the agent was browsing.
 */
export function planCompanyIdentification(run: AgentRun<CompanyAgentOutput>): PropertyChange[] {
  const { finalState, output } = run;
  const name = output.company_name?.trim();
  if (finalState === SUCCEEDED && output.company_found === true && isKnown(name)) {
    return [{ property: 'company', value: name }];
  }
  return [];
}
