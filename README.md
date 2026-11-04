# GTM automation case studies

Production go-to-market automations I designed and built alone at a B2B SaaS company. Each case study has its workflow logic as typed, tested TypeScript, a technical spec, and the results from the live workflows.

Everything is sanitised: no credentials, instance or portal IDs, people, or record data.

| Case study | What it does | Stack | Results |
| --- | --- | --- | --- |
| [Gong → Salesforce call notes](case-studies/gong-salesforce-call-notes/) | Turns each external sales call into nine structured MEDDPICC fields on the right Lead, Contact, and Opportunity. It never overwrites a rep's notes | Gong API, Zapier, JavaScript code steps, OpenAI, Salesforce | Live since June 2026. ~100 calls a month. Saves AEs 15–30 minutes per call |
| [HubSpot AI contact enrichment](case-studies/hubspot-ai-enrichment/) | Four workflows and five AI agents complete name, company, size, industry, and target vertical on every new Contact | HubSpot workflows, HubSpot AI agents, web research | Live since September 2026. ~200 Contacts a month. 95% fill rate, 90% accuracy |

## What the two have in common

- **The model fills gaps; it never overwrites people.** Rep-entered Opportunity notes win over generated ones, and enrichment writes only to empty fields.
- **Closed output contracts.** Structured fields and exact allowed values, with an explicit "don't know" answer. Anything outside the contract writes nothing.
- **Code where no-code runs out, native steps everywhere else**, so the people who own the tools can still read the workflows.

## Run

Requires Node 23.6 or later (native TypeScript type stripping). No runtime dependencies.

```sh
npm install
npm run check   # tsc, then node --test across both case studies
```
