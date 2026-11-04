/**
 * Workflow 1: Name Completion. Splits Full name into First Name and Last Name when either is empty.
 *
 * Steps: run the Name Completion Agent, then two branch-and-write pairs, one per name component.
 * A component is written only when the run succeeded, the component is still empty on the
 * Contact, and the agent marked it found.
 */

import { SUCCEEDED, isKnown, type AgentRun, type Contact, type PropertyChange } from './contact.ts';

export interface NameAgentOutput {
  first_name_found: boolean;
  first_name: string;
  last_name_found: boolean;
  last_name: string;
}

export function enrollsInNameCompletion(contact: Contact): boolean {
  return isKnown(contact.full_name) && (!isKnown(contact.firstname) || !isKnown(contact.lastname));
}

export function planNameCompletion(contact: Contact, run: AgentRun<NameAgentOutput>): PropertyChange[] {
  const { finalState, output } = run;
  const changes: PropertyChange[] = [];
  if (finalState !== SUCCEEDED) return changes;
  if (!isKnown(contact.firstname) && output.first_name_found === true && isKnown(output.first_name)) {
    changes.push({ property: 'firstname', value: output.first_name });
  }
  if (!isKnown(contact.lastname) && output.last_name_found === true && isKnown(output.last_name)) {
    changes.push({ property: 'lastname', value: output.last_name });
  }
  return changes;
}
