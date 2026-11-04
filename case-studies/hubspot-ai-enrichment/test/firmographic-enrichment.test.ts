import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  enrollsInFirmographicEnrichment,
  runFirmographicEnrichment,
  type CompanySizeAgentOutput,
  type FirmographicAgents,
  type IndustryAgentOutput,
} from '../src/firmographic-enrichment.ts';
import type { AgentRun, Contact } from '../src/contact.ts';

const NOW = new Date('2026-11-04T12:00:00Z');
const RECENT = '2026-10-01T00:00:00Z';

const sizeOk = (textResponse: string): AgentRun<CompanySizeAgentOutput> => ({ finalState: 'Succeeded', output: { textResponse } });
const industryOk = (label: string): AgentRun<IndustryAgentOutput> => ({
  finalState: 'Succeeded',
  output: { primaryIndustryClassification: label, supportingEvidenceNote: 'Official site: about page', textResponse: label },
});
const failed = { finalState: 'Failed', output: {} };

function agents(size: AgentRun<CompanySizeAgentOutput>, industry: AgentRun<IndustryAgentOutput>): FirmographicAgents {
  return { companySize: async () => size, industry: async () => industry };
}

describe('enrollsInFirmographicEnrichment', () => {
  const base: Contact = { company: 'Acme', createdate: RECENT, company_size__c: '100 to 249', industry_new: 'Retail' };

  it('enrolls recent Contacts with a company and a missing size, or a missing or "Other" industry', () => {
    assert.equal(enrollsInFirmographicEnrichment({ ...base, company_size__c: '' }, NOW), true);
    assert.equal(enrollsInFirmographicEnrichment({ ...base, industry_new: null }, NOW), true);
    assert.equal(enrollsInFirmographicEnrichment({ ...base, industry_new: 'Other' }, NOW), true);
  });

  it('skips complete Contacts, Contacts with no company, and Contacts older than 90 days', () => {
    assert.equal(enrollsInFirmographicEnrichment(base, NOW), false);
    assert.equal(enrollsInFirmographicEnrichment({ ...base, company: '', industry_new: '' }, NOW), false);
    assert.equal(enrollsInFirmographicEnrichment({ ...base, industry_new: '', createdate: '2026-08-05T11:59:59Z' }, NOW), false);
    assert.equal(enrollsInFirmographicEnrichment({ ...base, industry_new: '', createdate: 'not a date' }, NOW), false);
  });
});

describe('runFirmographicEnrichment', () => {
  it('fills size then industry when both are missing', async () => {
    const result = await runFirmographicEnrichment({ company: 'Acme' }, agents(sizeOk('250 to 499'), industryOk('Software & IT')));
    assert.deepEqual(result.agentsRun, ['companySize', 'industry']);
    assert.deepEqual(result.changes, [
      { property: 'company_size__c', value: '250 to 499' },
      { property: 'industry_new', value: 'Software & IT' },
    ]);
  });

  it('skips the size agent when size is known, and re-classifies "Other"', async () => {
    const result = await runFirmographicEnrichment(
      { company: 'Acme', company_size__c: '1 to 99', industry_new: 'Other' },
      agents(sizeOk('ignored'), industryOk('Construction')),
    );
    assert.deepEqual(result.agentsRun, ['industry']);
    assert.deepEqual(result.changes, [{ property: 'industry_new', value: 'Construction' }]);
  });

  it('skips the industry agent when industry is already set', async () => {
    const result = await runFirmographicEnrichment({ company: 'Acme', industry_new: 'Retail' }, agents(sizeOk('50,000+'), industryOk('Other')));
    assert.deepEqual(result.agentsRun, ['companySize']);
    assert.deepEqual(result.changes, [{ property: 'company_size__c', value: '50,000+' }]);
  });

  it('accepts a size answer that differs only in case, spacing, or a trailing period', async () => {
    const result = await runFirmographicEnrichment({ company: 'Acme', industry_new: 'Retail' }, agents(sizeOk(' 250 TO 499. '), industryOk('')));
    assert.deepEqual(result.changes, [{ property: 'company_size__c', value: '250 to 499' }]);
  });

  it('continues to industry when the size answer is empty or not an allowed range', async () => {
    for (const answer of ['', '250-499', 'About 300 employees']) {
      const result = await runFirmographicEnrichment({ company: 'Acme' }, agents(sizeOk(answer), industryOk('Retail')));
      assert.deepEqual(result.changes, [{ property: 'industry_new', value: 'Retail' }], answer);
    }
  });

  it('still classifies industry when the size agent fails', async () => {
    const result = await runFirmographicEnrichment({ company: 'Acme' }, agents(failed, industryOk('Retail')));
    assert.deepEqual(result, { changes: [{ property: 'industry_new', value: 'Retail' }], agentsRun: ['companySize', 'industry'] });
  });

  it('routes on the structured classification, not the free-text response', async () => {
    const run: AgentRun<IndustryAgentOutput> = {
      finalState: 'Succeeded',
      output: { primaryIndustryClassification: 'Education', supportingEvidenceNote: '', textResponse: 'Retail' },
    };
    const result = await runFirmographicEnrichment({ company: 'Acme', company_size__c: '1 to 99' }, agents(sizeOk(''), run));
    assert.deepEqual(result.changes, [{ property: 'industry_new', value: 'Education' }]);
  });

  it('writes no industry from a failed, empty, or unlisted classification', async () => {
    const contact = { company: 'Acme', company_size__c: '1 to 99' };
    for (const run of [failed, industryOk(''), industryOk('Fintech')]) {
      assert.deepEqual((await runFirmographicEnrichment(contact, agents(sizeOk(''), run))).changes, []);
    }
  });
});
