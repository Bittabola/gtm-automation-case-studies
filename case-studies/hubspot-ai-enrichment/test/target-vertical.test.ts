import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { enrollsInTargetVertical, planTargetVertical } from '../src/target-vertical.ts';
import { TARGET_VERTICALS } from '../src/taxonomies.ts';

describe('enrollsInTargetVertical', () => {
  it('enrolls Contacts with an industry and a domain but no vertical yet', () => {
    assert.equal(enrollsInTargetVertical({ industry_new: 'Retail', hs_email_domain: 'acme.example' }), true);
  });

  it('skips Contacts already tagged, or missing industry or domain', () => {
    assert.equal(enrollsInTargetVertical({ industry_new: 'Retail', hs_email_domain: 'acme.example', target_vertical: 'Senior Living' }), false);
    assert.equal(enrollsInTargetVertical({ industry_new: '', hs_email_domain: 'acme.example' }), false);
    assert.equal(enrollsInTargetVertical({ industry_new: 'Retail' }), false);
  });
});

describe('planTargetVertical', () => {
  it('writes each allowed label exactly', () => {
    for (const label of TARGET_VERTICALS) {
      assert.deepEqual(planTargetVertical({ finalState: 'Succeeded', output: { textResponse: label } }), [
        { property: 'target_vertical', value: label },
      ]);
    }
  });

  it('maps case, spacing, and trailing-period variants to the canonical label', () => {
    for (const textResponse of ['higher education', ' Higher Education. ', 'HIGHER EDUCATION']) {
      assert.deepEqual(planTargetVertical({ finalState: 'Succeeded', output: { textResponse } }), [
        { property: 'target_vertical', value: 'Higher Education' },
      ], textResponse);
    }
  });

  it('writes nothing for "not a target", other wording, or a failed run', () => {
    for (const textResponse of ['', 'Banks', 'Universities', 'Higher Education (likely)']) {
      assert.deepEqual(planTargetVertical({ finalState: 'Succeeded', output: { textResponse } }), [], textResponse);
    }
    assert.deepEqual(planTargetVertical({ finalState: 'Failed', output: { textResponse: 'Senior Living' } }), []);
  });
});
