# Gong → Salesforce call notes

A production Zapier workflow I built for the sales team at a B2B SaaS company. When an AE's external call is processed in Gong, it pulls the transcript, has an LLM extract MEDDPICC qualification notes into nine structured fields, and writes them to the right Salesforce record: the Lead, or the Contact and its open Opportunity.

This folder holds the workflow's logic as typed, tested TypeScript, plus a full technical spec. It's sanitised: no credentials, instance URLs, people, or verbatim prompts.

## Results from the live workflow

| | |
| --- | --- |
| Live since | June 2026, still running |
| Volume | ~100 calls a month |
| Replaced | AEs typing MEDDPICC notes into Salesforce by hand after each call |
| Time saved | 15–30 minutes of AE time per call, so roughly 25–50 AE hours a month at current volume |

## How it works

```mermaid
flowchart TD
  A[Gong webhook] --> B{External call,<br/>CRM record attached,<br/>AE in Enabled AEs table?}
  B -- no --> X[end, no write]
  B -- yes --> C[Gong API: transcript<br/>+ call parties and start time]
  C --> D["Code: resolve Lead/Contact ID,<br/>drop Small Talk, label speakers by name<br/>(src/prepare-call.ts)"]
  D --> E[LLM: 9 structured fields<br/>OpenAI gpt-5.4-mini]
  E --> F[Salesforce: find record by Id]
  F --> G{"Which record?<br/>(src/routing.ts)"}
  G -- unconverted Lead --> H[Update Lead]
  G -- converted Lead<br/>or Contact --> I[Update Contact]
  G -- not found --> X
  I --> J{Converted Lead with<br/>a valid Opportunity ID?}
  J -- yes --> K[SOQL: fetch that Opportunity]
  J -- no --> J2[SOQL: Contact's latest open<br/>Opportunity by contact role]
  J2 -- none --> X
  J2 --> K
  K --> L["Code: fill blanks only,<br/>overwrite dated latest-call notes<br/>(src/merge-opportunity.ts)"]
  L --> M[Update Opportunity]
```

## Design decisions

- **The model never overwrites a rep.** On the Opportunity, any non-blank MEDDPICC value already there wins; the LLM only fills empty fields. Opportunities are where forecasting happens, so rep-entered notes take precedence over generated ones.
- **New calls still land.** A separate `Latest_Call_Notes__c` field gets the dated notes of every call, so the rep-wins rule never leaves the Opportunity stale.
- **Notes follow the record.** Gong attaches whatever CRM IDs the participants had when the call was logged, often a Lead that has since converted. The workflow follows `ConvertedContactId` and `ConvertedOpportunityId`, and when there's no converted Opportunity it finds the Contact's latest open one through `OpportunityContactRole`.
- **Lead beats Contact when both are attached.** An unconverted Lead is where pre-opportunity qualification belongs, so ID resolution prefers `00Q` over `003`.
- **Clean the transcript before the model sees it.** Gong returns nested monologue/sentence JSON with numeric speaker IDs. The Code step flattens it to one line per monologue, `HH:MM:SS-HH:MM:SS [Topic] Name (External): text`, and drops Gong's `Small Talk` topic. The model can then tell the prospect from the AE, and the dropped topic cuts tokens and noise.
- **Facts and inferences stay apart.** The structured fields hold only what was said. Inferences go only in the long-form notes, each one labelled `Inference:`.
- **Structured fields, not one blob.** The extraction returns nine named fields that map 1:1 to Salesforce custom fields. Reps get filterable, reportable data per MEDDPICC dimension, plus one long-form call summary.
- **Validate IDs at every boundary.** Every Salesforce ID is format-checked before use, and the Contact ID is checked before it goes into SOQL. Every value is capped at the field length, so an oversized answer can't fail the update.
- **Code where no-code runs out.** ID parsing, transcript shaping, and the merge policy run as Code by Zapier (JavaScript) steps. Filters, Paths, and the Salesforce/Gong actions stay native, and the enabled-AE list is a Zapier Table, so sales ops can read and manage the Zap.

## Stack

| Layer | Used for |
| --- | --- |
| Gong | Call recording; webhook on call processed; REST API `POST /v2/calls/transcript` and `POST /v2/calls/extensive` |
| Zapier | Orchestration: Catch Hook, Filters, Paths, Tables, Webhooks, Code by Zapier (JS), AI by Zapier |
| OpenAI `gpt-5.4-mini` | Structured extraction, via AI by Zapier |
| Salesforce | Find Record, Find Record by Query (SOQL, incl. `OpportunityContactRole`), Update Lead / Contact / Opportunity; custom long-text fields |

## Folder layout

| Path | Zap step it reproduces |
| --- | --- |
| `src/routing.ts` | The intake Filters, the Paths that choose Lead vs Contact, and the Opportunity lookup (by ID or by contact role) |
| `src/prepare-call.ts` | Code step 1: CRM ID resolution, speaker names, transcript formatting |
| `src/merge-opportunity.ts` | Code step 2: Opportunity ID validation, fill-blanks merge, latest-call notes |
| `src/fields.ts` | LLM output fields → Salesforce field API names, per object; the field length cap |
| `test/` | Truth-table tests for routing; ID, transcript, speaker, merge, and length edge cases; a synthetic Gong response |
| `docs/spec.md` | Step-by-step spec, data contracts, field mapping, failure modes, known limitation |

Filters and Paths are native Zapier conditions; `routing.ts` models them as pure functions so the branch behaviour is testable.

## Known limitation

Nothing measures extraction quality yet. The next step is a labelled set of past calls with rep-verified fields, scored per field before any prompt or model change.
