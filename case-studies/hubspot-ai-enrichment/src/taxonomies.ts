/**
 * Closed value lists. Each one is both an agent's output contract (see docs/agents.md) and the
 * set of branches in the workflow that consumes it.
 */

export const COMPANY_SIZES = [
  '1 to 99',
  '100 to 249',
  '250 to 499',
  '500 to 999',
  '1000 to 2499',
  '2500 to 4999',
  '5000 to 9999',
  '10,000 to 49,999',
  '50,000+',
] as const;

export const INDUSTRIES = [
  'Agriculture, Forestry & Fishing',
  'Arts, Entertainment & Recreation',
  'Construction',
  'Education',
  'Energy, Oil & Gas, and Mining',
  'Financial Services, Insurance & Banking',
  'Government & Public Administration',
  'Healthcare & Social Assistance',
  'Hospitality & Food Services',
  'Manufacturing',
  'Non-Profit',
  'Pharmaceuticals & Biotech',
  'Professional Services',
  'Retail',
  'Software & IT',
  'Transportation & Logistics',
  'Utilities',
  'Wholesale',
  'Other',
] as const;

/** Illustrative. The real list is the sales team's ICP and is not published here. */
export const TARGET_VERTICALS = ['Higher Education', 'Senior Living', 'Restaurant Groups', 'Regional Banks'] as const;

/** Personal-mailbox domains excluded from Company Identification: there is no company to find. */
export const FREE_EMAIL_DOMAINS: ReadonlySet<string> = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'hotmail.com',
  'outlook.com',
  'live.com',
  'icloud.com',
  'me.com',
  'aol.com',
  'proton.me',
  'protonmail.com',
  'ymail.com',
  'msn.com',
  // Canadian webmail and ISP mailboxes
  'yahoo.ca',
  'hotmail.ca',
  'live.ca',
  'shaw.ca',
  'telus.net',
  'rogers.com',
  'sympatico.ca',
  'bell.net',
  'videotron.ca',
]);

export type CompanySize = (typeof COMPANY_SIZES)[number];
export type Industry = (typeof INDUSTRIES)[number];
export type TargetVertical = (typeof TARGET_VERTICALS)[number];

/**
 * Map an agent's answer to its canonical label, or undefined when it matches none. Case and
 * surrounding whitespace or a trailing period are ignored, so "software & it." still lands on "Software & IT";
 * anything else (a range written differently, a guess, an explanation) is rejected.
 */
export function matchLabel<T extends string>(values: readonly T[], answer: unknown): T | undefined {
  if (typeof answer !== 'string') return undefined;
  const normalized = answer.trim().replace(/\.+$/, '').toLowerCase();
  return values.find(value => value.toLowerCase() === normalized);
}
