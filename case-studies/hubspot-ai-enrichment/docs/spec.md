# Technical spec

How the four workflows behave, step by step. Code references point at the TypeScript in `src/`. All four workflows are Contact-based, use HubSpot's new workflow builder, and have repeat runs on.

"Matches" below means `matchLabel`: the answer equals an allowed label once case, surrounding whitespace and trailing periods are ignored. The canonical label is what gets written.

## Workflow 1: Name Completion

**Trigger** (`enrollsInNameCompletion`): Full name is known AND (First Name is unknown OR Last Name is unknown).

| # | Step | Does |
| --- | --- | --- |
| 1 | Agent: Name Completion Agent | Reads the Contact, returns `{first_name_found, first_name, last_name_found, last_name}` |
| 2 | Branch | Final state `Succeeded` → 3. Else end |
| 3 | Branch | First Name still unknown AND `first_name_found = true` AND `first_name` known → write First Name |
| 4 | Branch | Last Name still unknown AND `last_name_found = true` AND `last_name` known → write Last Name |

The two components are independent. A single-token name can fill First Name alone.

## Workflow 2: Company Identification

**Trigger** (`enrollsInCompanyIdentification`): Company Name is unknown AND Email is known AND Email Domain (trimmed, lower-cased) is not in `FREE_EMAIL_DOMAINS` AND the Contact has never submitted the newsletter form.

| # | Step | Does |
| --- | --- | --- |
| 1 | Agent: Company Name Agent | Browses the website behind the email domain, returns `{company_found, company_name}` |
| 2 | Branch | Final state `Succeeded` AND `company_found = true` AND trimmed `company_name` non-empty → 3. Else end |
| 3 | Edit record | Company Name ← trimmed `company_name` |

## Workflow 3: Firmographic Enrichment

**Trigger** (`enrollsInFirmographicEnrichment`): Company Name is known AND Create date is less than 90 days ago AND (Company Size is unknown OR Industry is unknown OR Industry = Other).

| # | Step | Does |
| --- | --- | --- |
| 1 | Branch | Company Size unknown → 2. Else → 4 |
| 2 | Agent: Company Size Agent | Returns one of 9 ranges, or '' |
| 3 | Branch | Final state `Succeeded` AND the answer matches `COMPANY_SIZES` → write Company Size. Then → 4 in every case |
| 4 | Branch | Industry unknown or Other → 5. Else end |
| 5 | Agent: Industry Agent | Returns `primaryIndustryClassification` (one of 19, or ''), `supportingEvidenceNote`, free text |
| 6 | Branch | Final state `Succeeded` AND the classification matches `INDUSTRIES` → write Industry. Else end |

`runFirmographicEnrichment` takes the two agents as injected functions, so tests can check which agents run as well as what gets written.

## Workflow 4: Target Vertical Classification

**Trigger** (`enrollsInTargetVertical`): Industry is known AND Email Domain is known AND Target Vertical is unknown.

| # | Step | Does |
| --- | --- | --- |
| 1 | Agent: Target Vertical Agent | Returns one target vertical, or '' |
| 2 | Branch | Final state `Succeeded` AND the answer matches `TARGET_VERTICALS` → write Target Vertical. Else end |

`TARGET_VERTICALS` in this repo is illustrative; the real list is not published.

## Write semantics

| Property | Written when | Overwrites? |
| --- | --- | --- |
| First Name, Last Name | the run succeeded, the field is empty, and the agent marked that component found | never |
| Company Name | the run succeeded with a verified, non-blank name | never (the trigger requires it empty) |
| Company Size | the run succeeded and the answer matches a range | never |
| Industry | the run succeeded and the classification matches a label | only "Other" |
| Target Vertical | the run succeeded and the answer matches a vertical | never |

No workflow clears a property.

## Failure modes

| Failure | Behaviour |
| --- | --- |
| Any agent run fails | That agent's field is not written. In workflow 3, a failed size run still goes on to industry |
| Agent answer differs only in case, spacing or a trailing period | Matched and written as the canonical label |
| Agent answer is anything else (`250-499`, `Universities`, an explanation) | No match, nothing written |
| Company agent can't identify the company | Nothing written; Company Name stays empty |
| A rep or form sets Company Name while the agent runs | Kept. No step clears or overwrites it |

## Notes

- **Email Domain** is HubSpot's default contact property `hs_email_domain`, which HubSpot sets automatically.
- **Dates:** HubSpot evaluates "less than 90 days ago" in the portal timezone. `enrollsInFirmographicEnrichment` uses elapsed time, which can differ by up to a day at the boundary.
