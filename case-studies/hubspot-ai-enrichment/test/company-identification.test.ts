import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { enrollsInCompanyIdentification, planCompanyIdentification } from '../src/company-identification.ts';
import type { Contact } from '../src/contact.ts';

const NEWSLETTER = 'newsletter-form';
const lead: Contact = { email: 'jo@acme.example', hs_email_domain: 'acme.example' };

describe('enrollsInCompanyIdentification', () => {
  it('enrolls a business-email Contact with no company', () => {
    assert.equal(enrollsInCompanyIdentification(lead, ['demo-form'], NEWSLETTER), true);
  });

  it('skips Contacts that already have a company, or have no email or domain', () => {
    assert.equal(enrollsInCompanyIdentification({ ...lead, company: 'Acme' }, [], NEWSLETTER), false);
    assert.equal(enrollsInCompanyIdentification({ ...lead, email: '' }, [], NEWSLETTER), false);
    assert.equal(enrollsInCompanyIdentification({ ...lead, hs_email_domain: null }, [], NEWSLETTER), false);
  });

  it('skips personal mailbox domains', () => {
    assert.equal(enrollsInCompanyIdentification({ ...lead, hs_email_domain: 'gmail.com' }, [], NEWSLETTER), false);
    assert.equal(enrollsInCompanyIdentification({ ...lead, hs_email_domain: 'proton.me' }, [], NEWSLETTER), false);
  });

  it('skips Canadian webmail and ISP domains, matching case-insensitively', () => {
    for (const domain of ['hotmail.ca', 'yahoo.ca', 'shaw.ca', 'telus.net', ' Rogers.COM ']) {
      assert.equal(enrollsInCompanyIdentification({ ...lead, hs_email_domain: domain }, [], NEWSLETTER), false, domain);
    }
  });

  it('skips newsletter subscribers', () => {
    assert.equal(enrollsInCompanyIdentification(lead, ['demo-form', NEWSLETTER], NEWSLETTER), false);
  });
});

describe('planCompanyIdentification', () => {
  it('writes a verified name from a successful run, trimmed', () => {
    const run = { finalState: 'Succeeded', output: { company_found: true, company_name: ' Acme Corp ' } };
    assert.deepEqual(planCompanyIdentification(run), [{ property: 'company', value: 'Acme Corp' }]);
  });

  it('writes nothing on every other outcome, so a value saved mid-run survives', () => {
    assert.deepEqual(planCompanyIdentification({ finalState: 'Succeeded', output: { company_found: false, company_name: '' } }), []);
    // found=true with a blank name violates the contract; the branch still refuses it.
    assert.deepEqual(planCompanyIdentification({ finalState: 'Succeeded', output: { company_found: true, company_name: '  ' } }), []);
    assert.deepEqual(planCompanyIdentification({ finalState: 'Failed', output: { company_found: true, company_name: 'Acme' } }), []);
    assert.deepEqual(planCompanyIdentification({ finalState: 'Failed', output: {} }), []);
  });
});
