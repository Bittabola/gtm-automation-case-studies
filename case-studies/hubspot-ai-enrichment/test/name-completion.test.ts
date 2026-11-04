import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { enrollsInNameCompletion, planNameCompletion, type NameAgentOutput } from '../src/name-completion.ts';
import type { AgentRun } from '../src/contact.ts';

const both: AgentRun<NameAgentOutput> = {
  finalState: 'Succeeded',
  output: { first_name_found: true, first_name: 'Ana María', last_name_found: true, last_name: 'de la Cruz' },
};

describe('enrollsInNameCompletion', () => {
  it('enrolls when Full name is known and either component is missing', () => {
    assert.equal(enrollsInNameCompletion({ full_name: 'Ana María de la Cruz' }), true);
    assert.equal(enrollsInNameCompletion({ full_name: 'Ana María de la Cruz', firstname: 'Ana María' }), true);
    assert.equal(enrollsInNameCompletion({ full_name: 'Ana María de la Cruz', lastname: 'de la Cruz' }), true);
  });

  it('skips Contacts with no Full name, or with both components filled', () => {
    assert.equal(enrollsInNameCompletion({ full_name: '' }), false);
    assert.equal(enrollsInNameCompletion({ full_name: 'Ana Cruz', firstname: 'Ana', lastname: 'Cruz' }), false);
  });
});

describe('planNameCompletion', () => {
  it('writes both components when both are empty and validated', () => {
    assert.deepEqual(planNameCompletion({}, both), [
      { property: 'firstname', value: 'Ana María' },
      { property: 'lastname', value: 'de la Cruz' },
    ]);
  });

  it('never overwrites an existing component', () => {
    assert.deepEqual(planNameCompletion({ firstname: 'Ana' }, both), [{ property: 'lastname', value: 'de la Cruz' }]);
    assert.deepEqual(planNameCompletion({ firstname: 'Ana', lastname: 'Cruz' }, both), []);
  });

  it('treats each component independently: a single-token name fills only First Name', () => {
    const run: AgentRun<NameAgentOutput> = {
      finalState: 'Succeeded',
      output: { first_name_found: true, first_name: 'Cher', last_name_found: false, last_name: '' },
    };
    assert.deepEqual(planNameCompletion({}, run), [{ property: 'firstname', value: 'Cher' }]);
  });

  it('requires found=true and a non-empty value', () => {
    const notFound = { finalState: 'Succeeded', output: { ...both.output, first_name_found: false } };
    const empty = { finalState: 'Succeeded', output: { ...both.output, last_name: '' } };
    assert.deepEqual(planNameCompletion({}, notFound), [{ property: 'lastname', value: 'de la Cruz' }]);
    assert.deepEqual(planNameCompletion({}, empty), [{ property: 'firstname', value: 'Ana María' }]);
  });

  it('writes nothing from a failed run, even one that reports found names', () => {
    assert.deepEqual(planNameCompletion({}, { finalState: 'Failed', output: {} }), []);
    assert.deepEqual(planNameCompletion({}, { ...both, finalState: 'Failed' }), []);
  });
});
