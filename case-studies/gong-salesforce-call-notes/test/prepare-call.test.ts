import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fixture from './fixtures/gong-transcript-response.json' with { type: 'json' };
import { TRUNCATION_MARKER, formatTranscript, prepareCall, resolveCrmRecord, speakerLabels } from '../src/prepare-call.ts';

const LEAD_18 = '00Q5f00000AbCdEFGH';
const LEAD_15 = '00Q5f00000AbCdE';
const CONTACT_18 = '0035f00000XyZaBCDE';

describe('resolveCrmRecord', () => {
  it('prefers a Lead over a Contact regardless of order', () => {
    assert.deepEqual(resolveCrmRecord(`${CONTACT_18};${LEAD_18}`), {
      crmRecordId: LEAD_18,
      crmObject: 'Lead',
      crmContactId: '',
    });
  });

  it('falls back to a Contact and exposes it as crmContactId', () => {
    assert.deepEqual(resolveCrmRecord(`0015f00000AccountX, ${CONTACT_18}`), {
      crmRecordId: CONTACT_18,
      crmObject: 'Contact',
      crmContactId: CONTACT_18,
    });
  });

  it('accepts 15-character IDs and array input', () => {
    assert.equal(resolveCrmRecord(['0015f00000AccountX', LEAD_15]).crmRecordId, LEAD_15);
  });

  it('ignores IDs that are not delimited, and ID lengths other than 15 or 18', () => {
    assert.throws(
      () => resolveCrmRecord(`x${LEAD_18};${LEAD_18}9;00Q5f00000AbCdEF`),
      /No valid Salesforce Lead or Contact ID/,
    );
  });

  it('throws when only Account or Opportunity IDs are attached', () => {
    assert.throws(() => resolveCrmRecord('0015f00000AccountX;0065f00000OppAbCDE'), /No valid Salesforce/);
  });
});

describe('formatTranscript', () => {
  it('drops excluded topics and blank monologues, and labels time, topic and speaker', () => {
    const result = formatTranscript(fixture, { excludeTopics: 'small talk, Weather ' });
    assert.equal(result.callId, '7782342274025937895');
    assert.equal(result.segmentCount, 2);
    assert.equal(
      result.transcriptText,
      [
        '00:01:01-00:01:10 [Call Setup] 6432345678555530067: We run recognition through a spreadsheet today. Managers forget to update it.',
        '01:02:05-01:02:11 1152331045553371110: What does your approval process look like?',
      ].join('\n'),
    );
    assert.deepEqual(JSON.parse(result.segmentsJson)[1], {
      speakerId: '1152331045553371110',
      topic: null,
      startMs: 3725000,
      endMs: 3731999,
      text: 'What does your approval process look like?',
    });
  });

  it('keeps every topic when no exclusions are given', () => {
    assert.equal(formatTranscript(fixture).segmentCount, 3);
  });

  it('parses the raw response body when the webhook step returns a string', () => {
    assert.deepEqual(formatTranscript(JSON.stringify(fixture)), formatTranscript(fixture));
  });

  it('truncates past maxChars and marks the cut', () => {
    const { transcriptText } = formatTranscript(fixture, { maxChars: 20 });
    assert.equal(transcriptText, `00:00:01-00:00:06 [S${TRUNCATION_MARKER}`);
  });

  it('throws when Gong returns no transcript for the call', () => {
    assert.throws(() => formatTranscript({ callTranscripts: [] }), /No callTranscripts\[0\]/);
  });
});

describe('speaker names', () => {
  const extensive = {
    calls: [
      {
        parties: [
          { speakerId: '6432345678555530067', name: 'Jordan Prospect', affiliation: 'External' },
          { speakerId: '1152331045553371110', name: ' Sam Seller ', affiliation: 'Internal' },
          { speakerId: '999', name: 'Dial-in', affiliation: 'Unknown' },
          { speakerId: null, name: 'Silent attendee', affiliation: 'External' },
          { speakerId: '777', name: '', affiliation: 'External' },
        ],
      },
    ],
  };

  it('maps speaker IDs to name and side, skipping parties Gong could not attribute', () => {
    assert.deepEqual(
      speakerLabels(extensive),
      new Map([
        ['6432345678555530067', 'Jordan Prospect (External)'],
        ['1152331045553371110', 'Sam Seller (Internal)'],
        ['999', 'Dial-in'],
      ]),
    );
    assert.deepEqual(speakerLabels({}), new Map());
  });

  it('labels transcript lines with names, keeping the ID for unmapped speakers', () => {
    const named = formatTranscript(fixture, { excludeTopics: 'Small Talk', speakers: speakerLabels(extensive) });
    assert.match(named.transcriptText, /\[Call Setup\] Jordan Prospect \(External\): We run/);
    assert.match(named.transcriptText, /01:02:11 Sam Seller \(Internal\): What does/);
    const partial = formatTranscript(fixture, { speakers: new Map([['1152331045553371110', 'Sam Seller (Internal)']]) });
    assert.match(partial.transcriptText, /6432345678555530067: We run/);
  });
});

describe('prepareCall', () => {
  it('fails on a missing CRM record before reading the transcript', () => {
    assert.throws(
      () => prepareCall({ crmIds: '', transcriptResponse: 'not json' }),
      /No valid Salesforce Lead or Contact ID/,
    );
  });
});
