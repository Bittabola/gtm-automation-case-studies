import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { resolveCrmRecord } from '../src/prepare-call.ts';
import {
  intakeDecision,
  opportunityByContactRoleQuery,
  opportunityIdFromContactRoles,
  planRecordUpdate,
  type GongCallEvent,
} from '../src/routing.ts';
import { FIELD_MAX_CHARS } from '../src/fields.ts';

const REPS = new Set(['ae.one@example.com']);
const LEAD = '00Q5f00000AbCdEFGH';
const CONTACT = '0035f00000XyZaBCDE';
const CONVERTED_CONTACT = '0035f00000ConvRTED';
const OPP = '0065f00000OppAbCDE';

describe('intakeDecision', () => {
  const call: GongCallEvent = { id: '1', scope: 'External', primaryUserEmail: 'AE.One@example.com', contactCrmIds: LEAD };

  it('processes external calls owned by an enabled rep, matching email case-insensitively', () => {
    assert.equal(intakeDecision(call, REPS), 'process');
  });

  it('skips calls with no CRM record, internal calls, and reps who are not enabled', () => {
    assert.equal(intakeDecision({ ...call, contactCrmIds: '' }, REPS), 'skip:no-crm-id');
    assert.equal(intakeDecision({ ...call, contactCrmIds: null }, REPS), 'skip:no-crm-id');
    assert.equal(intakeDecision({ ...call, scope: 'Internal' }, REPS), 'skip:not-external');
    assert.equal(intakeDecision({ ...call, primaryUserEmail: 'ae.two@example.com' }, REPS), 'skip:rep-not-enabled');
  });
});

describe('planRecordUpdate', () => {
  const extraction = { sf_prospect_painpoints: 'pain', sf_how_did_you_hear: 'G2' };

  it('updates an unconverted Lead with all nine fields and stops', () => {
    const plan = planRecordUpdate(resolveCrmRecord(LEAD), { id: LEAD, IsConverted: false }, extraction);
    assert.equal(plan.write?.action, 'update_lead');
    assert.equal(plan.write?.recordId, LEAD);
    assert.equal(Object.keys(plan.write?.fields ?? {}).length, 9);
    assert.equal(plan.write?.fields.Prospect_Painpoints__c, 'pain');
    assert.equal(plan.write?.fields.Call_Notes__c, '');
    assert.equal(plan.opportunity, null);
  });

  it('follows a converted Lead to its Contact and Opportunity', () => {
    const plan = planRecordUpdate(
      resolveCrmRecord(LEAD),
      { id: LEAD, IsConverted: 'true', ConvertedContactId: CONVERTED_CONTACT, ConvertedOpportunityId: OPP },
      extraction,
    );
    assert.equal(plan.write?.action, 'update_contact');
    assert.equal(plan.write?.recordId, CONVERTED_CONTACT);
    assert.deepEqual(plan.opportunity, { by: 'id', opportunityId: OPP });
  });

  it("falls back to the converted Contact's roles when the Lead has no valid Opportunity", () => {
    const found = { id: LEAD, IsConverted: 1, ConvertedContactId: CONVERTED_CONTACT };
    const byRole = { by: 'contact-role', contactId: CONVERTED_CONTACT };
    assert.deepEqual(planRecordUpdate(resolveCrmRecord(LEAD), found, extraction).opportunity, byRole);
    assert.deepEqual(
      planRecordUpdate(resolveCrmRecord(LEAD), { ...found, ConvertedOpportunityId: '0015f00000AccountX' }, extraction).opportunity,
      byRole,
    );
  });

  it("updates a Contact by its own ID, then finds its Opportunity through the Contact's roles", () => {
    const plan = planRecordUpdate(resolveCrmRecord(CONTACT), { id: CONTACT }, extraction);
    assert.equal(plan.write?.action, 'update_contact');
    assert.equal(plan.write?.recordId, CONTACT);
    assert.deepEqual(plan.opportunity, { by: 'contact-role', contactId: CONTACT });
  });

  it('writes nothing when Salesforce has no matching record', () => {
    assert.deepEqual(planRecordUpdate(resolveCrmRecord(LEAD), undefined, extraction), { write: null, opportunity: null });
  });

  it('caps oversized LLM answers at the field length', () => {
    const plan = planRecordUpdate(resolveCrmRecord(LEAD), { id: LEAD }, { sf_call_notes: 'x'.repeat(FIELD_MAX_CHARS + 500) });
    const notes = plan.write?.fields.Call_Notes__c ?? '';
    assert.equal(notes.length, FIELD_MAX_CHARS);
    assert.ok(notes.endsWith('...[truncated]'));
  });
});

describe('Opportunity lookup by contact role', () => {
  it("queries the Contact's most recently modified open Opportunity", () => {
    assert.equal(
      opportunityByContactRoleQuery(CONTACT),
      `SELECT OpportunityId FROM OpportunityContactRole WHERE ContactId = '${CONTACT}' AND Opportunity.IsClosed = false ORDER BY Opportunity.LastModifiedDate DESC LIMIT 1`,
    );
  });

  it('refuses to build a query from anything but a Contact ID', () => {
    assert.throws(() => opportunityByContactRoleQuery("003' OR Name != '"), /Invalid Contact ID format/);
    assert.throws(() => opportunityByContactRoleQuery(LEAD), /Invalid Contact ID format/);
  });

  it('returns the first row when it holds a valid Opportunity ID, else null', () => {
    assert.equal(opportunityIdFromContactRoles([{ OpportunityId: OPP }, { OpportunityId: '0065f00000OldOppXX' }]), OPP);
    assert.equal(opportunityIdFromContactRoles([]), null);
    assert.equal(opportunityIdFromContactRoles([{ OpportunityId: '0015f00000AccountX' }]), null);
  });
});
