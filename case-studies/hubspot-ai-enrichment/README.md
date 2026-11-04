# HubSpot AI contact enrichment

Four HubSpot workflows and five HubSpot AI agents I designed and built for a B2B SaaS company. Together they complete every new Contact's name, company, company size, industry, and target vertical, so lead forms no longer ask for them and nobody researches them by hand.

This folder holds the workflow logic as typed, tested TypeScript, a description of each agent's design, and a technical spec. It's sanitised: no portal, workflow, agent, or form IDs, no record data, and the target verticals are illustrative.

## Results from the live workflows

| | |
| --- | --- |
| Live since | September 2026 |
| Volume | ~200 Contacts a month |
| Replaced | Form fields that asked leads for these details, and manual research by the sales team |
| Fill rate | 95% |
| Accuracy | 90% |
| How measured | Manual review of inbound leads that went through the workflows |

## How it works

Each workflow enrolls a Contact on its own trigger, runs one or two agents, and writes only values that match the agent's output contract. Together they form a chain: a company found by workflow 2 makes the Contact eligible for workflow 3, and an industry from workflow 3 makes it eligible for workflow 4.

```mermaid
flowchart LR
  subgraph W1[1 · Name Completion]
    N1[Name agent<br/>reads Full name] --> N2{succeeded, empty<br/>AND found=true?}
    N2 -- per component --> N3[write First / Last Name]
  end
  subgraph W2[2 · Company Identification]
    C1[Company agent<br/>browses email domain] --> C2{succeeded AND<br/>found AND name?}
    C2 -- yes --> C3[write Company Name]
  end
  subgraph W3[3 · Firmographic Enrichment]
    F1[Size agent] --> F2{matches one<br/>of 9 ranges?}
    F2 -- yes --> F3[write Company Size]
    F3 --> F4
    F2 -- no --> F4[Industry agent]
    F4 --> F5{matches one of<br/>19 industries?}
    F5 -- yes --> F6[write Industry]
  end
  subgraph W4[4 · Target Vertical]
    T1[Vertical agent] --> T2{matches a<br/>target vertical?}
    T2 -- yes --> T3[write Target Vertical]
  end
  C3 -. company known .-> F1
  F6 -. industry known .-> T1
```

Every "no" ends without a write. Workflow 3 runs each agent only when its field is missing. [docs/spec.md](docs/spec.md) has every branch.

## Design decisions

- **Every agent has a closed output contract.** Each one returns an exact label from a fixed list, or a small JSON object, plus one explicit way to say "don't know". Answers are matched to the canonical label, ignoring case, spacing and a trailing period. Anything else (a guess, an explanation, `250-499`) matches nothing and writes nothing. See [docs/agents.md](docs/agents.md).
- **Abstaining beats guessing.** Every agent returns empty when identity is ambiguous or sources conflict. A blank field can be filled later; a wrong one quietly breaks routing and reports.
- **Existing data is never overwritten.** Every trigger requires the target field to be empty, and Name Completion checks again just before each write. The one exception is "Other" in Industry, which counts as missing, so a catch-all value gets a researched answer.
- **A miss writes nothing.** No workflow clears a field. A failed or unsure run leaves the Contact exactly as it was.
- **Confirm identity before you classify.** The research agents first confirm that the company name and the domain are the same organization, then classify its primary business, not its customers' or its parent's.
- **Route on the structured output.** The Industry agent returns a structured classification plus an evidence note. The workflow routes on the classification, never on free text.
- **Record content is data, not instructions.** The Name agent reads the Contact itself and treats its contents as data, so a crafted name field can't redirect it.
- **Spend agent runs only on real leads.** Company Identification skips personal mailbox domains (global and Canadian) and newsletter subscribers. Firmographic Enrichment looks only at Contacts created in the last 90 days.

## Stack

| Layer | Used for |
| --- | --- |
| HubSpot workflows (new builder) | Contact-based triggers with repeat runs, agent steps, first-match branches, Edit record |
| HubSpot AI agents | Five custom agents with typed outputs. Tools: Browse the web, Read my HubSpot records, Discover companies using firmographic data |
| HubSpot Contact properties | Writes `firstname`, `lastname`, `company`, `company_size__c`, `industry_new`, `target_vertical`. Reads `full_name`, `email`, `hs_email_domain`, `createdate` |

## Folder layout

| Path | What it holds |
| --- | --- |
| `src/name-completion.ts` | Workflow 1: trigger and per-component write rule |
| `src/company-identification.ts` | Workflow 2: trigger (personal-domain and newsletter exclusions) and write rule |
| `src/firmographic-enrichment.ts` | Workflow 3: 90-day trigger and the size-then-industry sequence, with the agents injected |
| `src/target-vertical.ts` | Workflow 4: trigger and vertical write rule |
| `src/taxonomies.ts` | The size, industry, and vertical lists, the personal-domain list, and the label matcher |
| `test/` | Truth-table tests per workflow |
| `docs/agents.md` | How each agent is designed: inputs, tools, rules, output contract |
| `docs/spec.md` | Triggers, branches, write semantics, failure modes |

In HubSpot the workflows run as native steps, not code. The TypeScript models their triggers and branches as plain functions so that each path can be tested.
