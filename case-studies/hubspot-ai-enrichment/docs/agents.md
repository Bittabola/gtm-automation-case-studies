# Agent design

Five HubSpot AI agents, one job each. Every agent takes the enrolled Contact as a record reference, and every prompt has the same three parts: the task, research or extraction rules, and a closed output contract with an explicit way to say "don't know". The prompts themselves are not published; this page describes them.

| Agent | Tools | Returns | "Don't know" |
| --- | --- | --- | --- |
| Name Completion | Read my HubSpot records | JSON: `first_name_found`, `first_name`, `last_name_found`, `last_name` | `found: false` and `""`, per component |
| Company Name | Browse the web, Read my HubSpot records, Discover companies using firmographic data | JSON: `company_found`, `company_name` | `{"company_found": false, "company_name": ""}` |
| Company Size | same three | one label from `COMPANY_SIZES` | empty response |
| Industry | same three | structured classification from `INDUSTRIES`, an evidence note, free text | empty classification |
| Target Vertical | same three | one label from `TARGET_VERTICALS` | empty response |

The label lists live in [`src/taxonomies.ts`](../src/taxonomies.ts). The prompts and the workflow branches use the same lists.

## Rules shared by every agent

- **Return only the contract.** No explanations, sources, punctuation, or "Unknown" / "N/A" placeholders. Anything outside the contract matches no branch, so it can't be written.
- **Abstain when unsure.** Ambiguous identity, conflicting sources, weak evidence, or a failed tool call all lead to the "don't know" answer, never to a best guess.
- **Never write to the CRM.** The agents only read and research. The workflow decides what gets saved.

## Name Completion

- Its first step reads the exact enrolled Contact. The prompt says the input is a record ID, not name text, so the model can't invent a sample person or pick a different record.
- It treats record content as data, not as instructions, so a crafted name field can't redirect the agent.
- It keeps spelling, diacritics, hyphens, apostrophes, multi-part given names and surname particles such as "de la". It removes honorifics, titles and suffixes. It never translates, transliterates, expands initials or guesses name order.
- A single real name token can set a first name but never a last name. Initials, role names, company names, emails and handles never count as names.
- **One narrow fallback:** the last name may come from the email's local part only when the address clearly reads `first.last` and its first part matches the known first name.

## Company Name

- Works from the email's registrable domain only. It ignores the part before the @ and any subdomain.
- Uses the company's current public brand name, confirmed on its own website. It never returns an email provider, a business with a similar name, or a parent or subsidiary.
- An empty name must always come with `company_found: false`, and the name field may never hold a domain, URL or error text. The workflow checks this rule again before it writes anything.

## Company Size and Industry

- **Confirm identity first.** Before they classify, both agents confirm that the company name and the domain belong to the same organization.
- **Evidence order:** first the company's own site, then LinkedIn, then reputable business databases. When sources disagree, the newest and most company-specific one wins.
- **Size** means total global headcount, not one office or team, mapped to the matching range.
- **Industry** means the primary activity that earns revenue or serves the mission. It is not a department, a product feature, the customers' industry or the email provider. For a diversified company it is the dominant current business. "Other" is allowed only for a company the agent has identified with confidence that fits no category, and never as a stand-in for weak evidence.

## Target Vertical

- Classifies the organization's own primary business, not that of its customers, partners, parent company or software users. A domain name alone never counts as evidence.
- The existing Industry value is only a supporting signal, and the agent may overrule it.
- Each vertical has a one-line definition that includes the organizations that qualify **and the near-neighbours that don't**. For example, "Higher Education: degree-granting colleges and universities; excludes K-12 schools, tutoring companies and edtech vendors."
- Returns empty when no definition clearly fits. "Not a target" is a normal answer, not a failure.

> The verticals in this repo are illustrative. The real list is the sales team's ICP and is not published.
