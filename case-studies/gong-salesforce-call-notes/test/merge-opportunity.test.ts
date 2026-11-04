import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { latestCallNotes, mergeOpportunityFields } from '../src/merge-opportunity.ts';
import { FIELD_MAX_CHARS } from '../src/fields.ts';

const OPP_ID = '0065f00000OppAbCDE';

describe('mergeOpportunityFields', () => {
  it('keeps rep-entered values, fills blanks from the LLM, and writes empty when both are blank', () => {
    const { opportunityId, fields } = mergeOpportunityFields(
      {
        id: OPP_ID,
        Prospect_Painpoints__c: 'Rep: manual spreadsheet process',
        Decision_Criteria_Notes__c: '   ',
        Pricing_Notes__c: null,
        Call_Notes__c: 'never read for the Opportunity',
      },
      {
        sf_prospect_painpoints: 'LLM: managers forget updates',
        sf_decision_criteria: 'LLM: Teams integration',
        sf_call_notes: 'Opportunity never receives call notes',
      },
    );

    assert.equal(opportunityId, OPP_ID);
    assert.deepEqual(fields, {
      Prospect_Painpoints__c: 'Rep: manual spreadsheet process',
      Decision_Criteria_Notes__c: 'LLM: Teams integration',
      Prospect_s_Key_Metrics__c: '',
      Business_Implication_Notes__c: '',
      Pricing_Notes__c: '',
      Signing_Process_Notes__c: '',
      Why_will_we_win_Why_will_we_lose__c: '',
      Latest_Call_Notes__c: 'Call:\nOpportunity never receives call notes',
    });
  });

  it("always overwrites the latest-call field, dated from Gong's call start", () => {
    const opportunity = { id: OPP_ID, Latest_Call_Notes__c: 'Call 2026-09-01:\nolder call' };
    const { fields } = mergeOpportunityFields(opportunity, { sf_call_notes: ' newer call ' }, { startedAt: '2026-10-14T16:30:00Z' });
    assert.equal(fields.Latest_Call_Notes__c, 'Call 2026-10-14:\nnewer call');
  });

  it('leaves the latest-call field alone when the call produced no notes', () => {
    const { fields } = mergeOpportunityFields({ id: OPP_ID }, { sf_call_notes: '  ' });
    assert.equal('Latest_Call_Notes__c' in fields, false);
  });

  it('drops an unparseable call date, and caps oversized values', () => {
    assert.equal(latestCallNotes('notes', { startedAt: 'not a date' }), 'Call:\nnotes');
    const { fields } = mergeOpportunityFields({ id: OPP_ID }, { sf_pricing_notes: 'x'.repeat(FIELD_MAX_CHARS * 2) });
    assert.equal(fields.Pricing_Notes__c?.length, FIELD_MAX_CHARS);
  });

  it('accepts 15-character Opportunity IDs', () => {
    assert.equal(mergeOpportunityFields({ id: '0065f00000OppAb' }, {}).opportunityId, '0065f00000OppAb');
  });

  it('rejects IDs that are not Opportunities', () => {
    assert.throws(() => mergeOpportunityFields({ id: '00Q5f00000AbCdEFGH' }, {}), /Invalid Opportunity ID format/);
    assert.throws(() => mergeOpportunityFields({}, {}), /Invalid Opportunity ID format/);
  });
});
