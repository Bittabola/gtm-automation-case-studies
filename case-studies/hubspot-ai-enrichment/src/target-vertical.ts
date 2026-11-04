/**
 * Workflow 4: Target Vertical Classification. Tags Contacts whose company is in one of the sales
 * team's target verticals, so routing and campaigns can segment on a single property.
 *
 * The Industry property is too broad for this. For example, "Education" holds universities (a
 * target here) as well as K-12 schools and edtech vendors (not targets).
 */

import { SUCCEEDED, isKnown, type AgentRun, type Contact, type PropertyChange } from './contact.ts';
import { TARGET_VERTICALS, matchLabel } from './taxonomies.ts';

export interface TargetVerticalAgentOutput {
  textResponse: string;
}

export function enrollsInTargetVertical(contact: Contact): boolean {
  return isKnown(contact.industry_new) && isKnown(contact.hs_email_domain) && !isKnown(contact.target_vertical);
}

/** An empty or unmatched answer means "not a target vertical" and writes nothing. */
export function planTargetVertical(run: AgentRun<TargetVerticalAgentOutput>): PropertyChange[] {
  const label = run.finalState === SUCCEEDED ? matchLabel(TARGET_VERTICALS, run.output.textResponse) : undefined;
  return label ? [{ property: 'target_vertical', value: label }] : [];
}
