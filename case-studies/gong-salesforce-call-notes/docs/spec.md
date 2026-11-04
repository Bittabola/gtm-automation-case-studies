# Technical spec

How the Zap behaves, step by step. Code references point at the TypeScript in `src/`.

## Steps

| # | Zap step | App / type | Does | Output consumed by |
| --- | --- | --- | --- | --- |
| 1 | Catch Hook | Webhooks by Zapier | Receives Gong's call webhook. Fields read: `id`, `scope`, `primaryUserEmail`, `contactCrmIds` | 2, 3, 4, 5, 6 |
| 2 | Filter | Filter by Zapier | Continue only if `contactCrmIds` is set **and** `scope` equals `external` (case-insensitive) | — |
| 3 | Find Records + Filter | Zapier Tables, Filter by Zapier | Look up `primaryUserEmail` in the *Enabled AEs* table; continue only if found. `intakeDecision()` | — |
| 4 | Custom Request | Webhooks by Zapier | `POST https://<tenant>.api.gong.io/v2/calls/transcript`, body `{"filter":{"callIds":["<id>"]}}`, Basic auth (access key + secret) | 6 |
| 5 | Custom Request | Webhooks by Zapier | `POST /v2/calls/extensive` for the call's parties and start time | 6, 9B.4 |
| 6 | Run JavaScript | Code by Zapier | `prepareCall()` with `speakerLabels()`: resolve the CRM record, flatten the transcript with speaker names, drop `Small Talk` | 7, 8, 9 |
| 7 | Get Completion | AI by Zapier | OpenAI `gpt-5.4-mini`; input `Transcript`; nine named text output fields | 9 |
| 8 | Find Record | Salesforce | Object = `crmObject` (Lead or Contact), field `Id` = `crmRecordId` | 9 |
| 9 | Paths | Paths by Zapier | Path A / Path B, below. `planRecordUpdate()` | — |
| 9A.1 | Update Lead | Salesforce | All nine fields onto the Lead | — |
| 9B.1 | Update Contact | Salesforce | All nine fields onto the Contact | — |
| 9B.2 | Paths | Paths by Zapier | `opportunity.by`: `id` → 9B.3a; `contact-role` → 9B.3b; none → end | — |
| 9B.3a | Find Record by Query | Salesforce | Opportunity `Id = '<ConvertedOpportunityId>'` | 9B.4 |
| 9B.3b | Find Record by Query ×2 | Salesforce | `opportunityByContactRoleQuery()`: the Contact's most recently modified open Opportunity; `opportunityIdFromContactRoles()` picks the ID; then fetch that Opportunity. No row → end | 9B.4 |
| 9B.4 | Run JavaScript | Code by Zapier | `mergeOpportunityFields()`: validate the ID, keep existing values, fill blanks, write the dated latest-call notes | 9B.5 |
| 9B.5 | Update Record | Salesforce | Seven MEDDPICC fields plus `Latest_Call_Notes__c` onto the Opportunity | — |

## Data contracts

### Gong transcript response (step 4 → 6)

```jsonc
{
  "callTranscripts": [
    {
      "callId": "7782342274025937895",
      "transcript": [
        {
          "speakerId": "6432345678555530067",
          "topic": "Call Setup",            // Gong topic label, or null
          "sentences": [
            { "start": 61000, "end": 66500, "text": "..." }   // ms from call start
          ]
        }
      ]
    }
  ]
}
```

A full synthetic example is in `test/fixtures/gong-transcript-response.json`.

### Gong call details (step 5 → 6, 9B.4)

`POST /v2/calls/extensive` with `{"filter":{"callIds":["<id>"]},"contentSelector":{"exposedFields":{"parties":true}}}`. Setting `exposedFields.parties` to `true` adds the call's participants to the response.

```jsonc
{
  "calls": [
    {
      "metaData": { "started": "2026-10-14T16:30:00Z" },
      "parties": [
        { "speakerId": "6432345678555530067", "name": "…", "affiliation": "External" }  // or "Internal", "Unknown"
      ]
    }
  ]
}
```

`speakerLabels()` turns `parties` into `speakerId → "Name (Affiliation)"`. Parties with no `speakerId` (they never spoke) or no name are skipped, and those speakers keep their numeric ID.

### Code step 1 output (step 6 → 7, 8, 9)

| Field | Meaning |
| --- | --- |
| `crmRecordId` | First Lead ID (`00Q…`) in `contactCrmIds`, else first Contact ID (`003…`). 15 or 18 characters, delimited by `;`, `,` or whitespace |
| `crmObject` | `Lead` or `Contact`, from the ID prefix |
| `crmContactId` | `crmRecordId` when it's a Contact, else `''` |
| `callId` | Gong call ID |
| `transcriptText` | One line per monologue: `HH:MM:SS-HH:MM:SS [Topic] Name (Affiliation): text`, or the speaker ID when Gong has no name |
| `segmentCount`, `segmentsJson` | Kept monologues as structured JSON (not consumed downstream) |

Monologues with an excluded topic, or with no non-blank sentence text, are dropped. `maxChars` truncation is supported; no limit is set.

### LLM output (step 7 → 9)

Nine plain-text fields, any of which may come back empty. See [Extraction design](#extraction-design).

## Branching

`found` is the result of step 8. "Converted" uses Zapier's truthiness rule: `true`, `1`, `"true"`, `"yes"`, `"1"`.

| `crmObject` | Record found? | `IsConverted` | `ConvertedOpportunityId` | Writes |
| --- | --- | --- | --- | --- |
| Lead | yes | false | — | Lead (Path A) |
| Lead | yes | true | valid `006…` | Contact = `ConvertedContactId`, then that Opportunity |
| Lead | yes | true | missing / invalid | Contact = `ConvertedContactId`, then its open Opportunity by contact role, if any |
| Contact | yes | — | — (Contacts don't carry it) | Contact = `crmRecordId`, then its open Opportunity by contact role, if any |
| either | no | — | — | nothing |

The Contact ID in Path B is the Zapier concatenation `{{crmContactId}}{{ConvertedContactId}}`. Exactly one side is non-empty for any record that reaches Path B: `crmContactId` is set only for Contacts, and `ConvertedContactId` exists only on converted Leads. Both IDs are format-checked before they're used; the Contact ID is checked again before it goes into SOQL.

## Field mapping

| LLM field | Lead / Contact field | Opportunity field |
| --- | --- | --- |
| `sf_prospect_painpoints` | `Prospect_Painpoints__c` | `Prospect_Painpoints__c` |
| `sf_decision_criteria` | `Decision_Criteria__c` | `Decision_Criteria_Notes__c` |
| `sf_prospects_key_metrics` | `Prospect_s_Key_Metrics__c` | `Prospect_s_Key_Metrics__c` |
| `sf_business_implication` | `Business_Implication__c` | `Business_Implication_Notes__c` |
| `sf_pricing_notes` | `Pricing_Notes__c` | `Pricing_Notes__c` |
| `sf_signing_process_notes` | `Signing_Process_Notes__c` | `Signing_Process_Notes__c` |
| `sf_why_will_we_win_or_lose` | `Why_will_we_win_Why_will_we_lose__c` | `Why_will_we_win_Why_will_we_lose__c` |
| `sf_call_notes` | `Call_Notes__c` | `Latest_Call_Notes__c` ² |
| `sf_how_did_you_hear` | `How_did_you_hear_about_us__c` ¹ | — |

¹ The deployed API name contains the company name; it's generalised here.
² Holds `Call YYYY-MM-DD:` and the latest call's notes.

Every value is capped at `FIELD_MAX_CHARS` (32,768, Salesforce's default Long Text Area length) before the write, with a `...[truncated]` marker. Set the constant to the deployed fields' length.

### Write semantics

| Object | Policy | Effect of a second call on the same record |
| --- | --- | --- |
| Lead, Contact | Overwrite with the latest extraction | Fields reflect the most recent call |
| Opportunity, MEDDPICC fields | Existing non-blank value wins; LLM fills blanks; blank on both sides writes `''` | Fields filled by an earlier call or a rep don't change |
| Opportunity, `Latest_Call_Notes__c` | Overwritten by every call that produced notes | Always the most recent call, dated |

Re-running a call regenerates the extraction, so Lead/Contact text can differ between runs. LLM output isn't deterministic.

## Extraction design

One AI by Zapier completion. The instruction frames the model as a note-taker for an AE preparing a demo after an inbound discovery call, and asks it to put pain, current process, and any mention of surveys, ROI, or turnover first. Each output field carries its own guidance:

| Field | Guidance |
| --- | --- |
| Pain points | Challenges, business impact, urgency, root causes. ≤ 3 bullets |
| Decision criteria | Evaluation criteria, must-have capabilities, expected financial impact. ≤ 3 bullets |
| Win / lose | Two sections, *win reasons* and *lose risks*, 1–3 each. Every bullet has the reason, a paraphrased piece of evidence, and who said it. Reasons flagged as decisive on the call are prefixed `<CRITICAL>` |
| Business implication | Barriers: budget, decision complexity, competition, executive preferences. ≤ 3 bullets |
| Key metrics | KPIs the prospect wants to move. ≤ 3 bullets |
| Pricing | What both sides said about price. 3–4 bullets |
| Signing process | Decision process, chain of command, budget approval, fiscal year, timeline, executive sponsor, who joins the demo. ≤ 3 bullets |
| Call notes | Long-form template: Attendees, Concerns, Overview (seats, headcount, HRIS, comms tools, as stated on the call), Selling points, the MEDDPICC sections, Potential barriers, Timeline, Next steps |
| Attribution | How the prospect heard about the company, only if stated on the call; otherwise empty |

Constraints that apply to every field:

- **Facts and inferences are separated.** The eight structured fields hold only what was said on the call. Inferences, such as likely budget or unstated pain, are allowed only in the call notes, and each one starts with `Inference:`.
- **Only what the transcript can support.** The Overview describes the company from what was said on the call. The step has no search tool, so the prompt no longer asks for web research.
- **Names come from Gong.** Speakers arrive as `Name (Internal)` / `Name (External)`. A name is written as `<???>` only when Gong has no name for that speaker.
- Plain text and bullets, no `**bold**`.

## Failure modes

| Condition | What happens |
| --- | --- |
| No CRM record on the call, internal call, or rep not in the Enabled AEs table | Filter stops the run. Zapier logs it as filtered, not as an error |
| `contactCrmIds` holds only Account / Opportunity IDs | Code step 1 throws `No valid Salesforce Lead or Contact ID…`; the run errors |
| Gong returns no transcript, or a non-2xx body | Code step 1 throws `No callTranscripts[0]…` (or a JSON parse error); the run errors |
| Gong returns no parties | Speakers keep their numeric IDs; the run continues |
| ID not found in Salesforce | Neither path matches; the run ends with no write and no error |
| Contact has no open Opportunity | Contact updated; the run ends after the contact-role query |
| A malformed Contact ID reaches the SOQL step | `opportunityByContactRoleQuery()` throws before a query is built |
| An LLM answer is longer than the field | Capped at `FIELD_MAX_CHARS` with a `...[truncated]` marker, so the update doesn't fail |
| LLM leaves a field empty | Lead/Contact: the empty value is mapped into the update. Opportunity: an existing value is kept, and a call with no notes leaves `Latest_Call_Notes__c` as it was |

Errored runs show up in Zapier's run history.

## Known limitation

| Limitation | Change I'd make |
| --- | --- |
| No measurement of extraction quality | Build a labelled set of past calls with rep-verified fields; score fill rate and accuracy per field before any prompt or model change |

## Notes

- `routing.ts` models native Zapier Filters and Paths. The Zap doesn't run it; it's the testable statement of the branch rules above.
- Every Gong request and response field used here is from Gong's API reference (OpenAPI spec V2): `/v2/calls/transcript` (`callTranscripts[].transcript[].speakerId / topic / sentences[].start / end / text`, times in ms from call start) and `/v2/calls/extensive` (`metaData.started` in ISO 8601, `parties[].speakerId / name / affiliation` with affiliation `Internal`, `External` or `Unknown`). The reference states that a transcript `speakerId` matches the `speakerId` of a party, and that only participants who spoke have one.
