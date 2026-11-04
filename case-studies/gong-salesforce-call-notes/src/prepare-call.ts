/**
 * The Zap's first Code step: resolve which Salesforce record the call belongs to,
 * then flatten Gong's transcript JSON into timestamped, topic-labelled plain text for the LLM.
 */

export type CrmObject = 'Lead' | 'Contact';

export interface CrmRecordRef {
  crmRecordId: string;
  crmObject: CrmObject;
  /** Set only when the call is attached to a Contact; the Contact update path relies on it. */
  crmContactId: string;
}

export interface GongSentence {
  start: number;
  end: number;
  text?: string | null;
}

export interface GongMonologue {
  speakerId: string;
  topic?: string | null;
  sentences?: GongSentence[] | null;
}

export interface GongCallTranscript {
  callId: string;
  transcript?: GongMonologue[] | null;
}

/** Response body of `POST /v2/calls/transcript`. */
export interface GongTranscriptResponse {
  callTranscripts?: GongCallTranscript[] | null;
}

export interface TranscriptSegment {
  speakerId: string;
  topic: string | null;
  startMs: number | null;
  endMs: number | null;
  text: string;
}

export interface FormattedTranscript {
  callId: string;
  transcriptText: string;
  segmentCount: number;
  segmentsJson: string;
}

/** One participant from `POST /v2/calls/extensive` with `contentSelector.exposedFields.parties`. */
export interface GongParty {
  speakerId?: string | null;
  name?: string | null;
  /** Gong returns "Internal", "External" or "Unknown". */
  affiliation?: string | null;
}

export interface GongExtensiveResponse {
  calls?: { metaData?: { started?: string | null } | null; parties?: GongParty[] | null }[] | null;
}

export interface TranscriptOptions {
  /** Comma-separated Gong topics to drop, case-insensitive. Production: `"Small Talk"`. */
  excludeTopics?: string;
  /** Truncate the transcript to this many characters. Unset in production. */
  maxChars?: number;
  /** speakerId → display label, from speakerLabels(). Unmapped speakers keep their Gong ID. */
  speakers?: ReadonlyMap<string, string>;
}

/**
 * Lead (00Q) or Contact (003) IDs, 15- or 18-character, delimited by `;`, `,` or whitespace.
 * The delimiter rule stops partial matches inside longer tokens.
 */
const CRM_ID_PATTERN = /(?:^|[;,\s])((?:00Q|003)[0-9A-Za-z]{12}(?:[0-9A-Za-z]{3})?)(?=[;,\s]|$)/g;

export const TRUNCATION_MARKER = '\n...[truncated]';

/**
 * Gong lists every CRM record linked to the call's participants. A Lead wins over a Contact:
 * an unconverted Lead is where pre-opportunity qualification notes belong.
 */
export function resolveCrmRecord(crmIds: string | string[] | null | undefined): CrmRecordRef {
  const source = Array.isArray(crmIds) ? crmIds.join(';') : String(crmIds ?? '');
  const ids = Array.from(source.matchAll(CRM_ID_PATTERN), (match) => match[1] ?? '');
  const crmRecordId = ids.find((id) => id.startsWith('00Q')) ?? ids.find((id) => id.startsWith('003'));
  if (!crmRecordId) {
    throw new Error('No valid Salesforce Lead or Contact ID was attached to this Gong call.');
  }
  const crmObject: CrmObject = crmRecordId.startsWith('003') ? 'Contact' : 'Lead';
  return { crmRecordId, crmObject, crmContactId: crmObject === 'Contact' ? crmRecordId : '' };
}

/**
 * speakerId → "Name (External)" for every party Gong could attribute. The model then sees who
 * said what, and which side they're on, instead of numeric IDs.
 */
export function speakerLabels(extensive: GongExtensiveResponse): Map<string, string> {
  const labels = new Map<string, string>();
  for (const party of extensive.calls?.[0]?.parties ?? []) {
    const name = party.name?.trim();
    if (!party.speakerId || !name) continue;
    const affiliation = party.affiliation?.trim();
    labels.set(party.speakerId, affiliation && affiliation !== 'Unknown' ? `${name} (${affiliation})` : name);
  }
  return labels;
}

/** Gong sentence timestamps are milliseconds from the start of the call. */
function msToHMS(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const h = String(Math.floor(totalSeconds / 3600)).padStart(2, '0');
  const m = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, '0');
  const s = String(totalSeconds % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

/**
 * One output line per monologue: `HH:MM:SS-HH:MM:SS [Topic] speaker: text`. The transcript
 * endpoint returns only speaker IDs, so names come from `options.speakers`.
 */
export function formatTranscript(
  response: string | GongTranscriptResponse,
  options: TranscriptOptions = {},
): FormattedTranscript {
  const payload: GongTranscriptResponse = typeof response === 'string' ? JSON.parse(response) : response;
  const call = payload.callTranscripts?.[0];
  if (!call) {
    throw new Error('No callTranscripts[0] found in the Gong transcript response.');
  }

  const excluded = new Set(
    (options.excludeTopics ?? '')
      .split(',')
      .map((topic) => topic.trim().toLowerCase())
      .filter(Boolean),
  );

  const segments: TranscriptSegment[] = [];
  const lines: string[] = [];

  for (const monologue of call.transcript ?? []) {
    const topic = monologue.topic ?? '';
    if (topic && excluded.has(topic.toLowerCase())) continue;

    const sentences = monologue.sentences ?? [];
    const text = sentences
      .map((sentence) => (sentence.text ?? '').trim())
      .filter(Boolean)
      .join(' ');
    if (!text) continue;

    const startMs = sentences[0]?.start ?? null;
    const endMs = sentences.at(-1)?.end ?? null;
    segments.push({ speakerId: monologue.speakerId, topic: monologue.topic ?? null, startMs, endMs, text });

    const timeLabel = startMs !== null && endMs !== null ? `${msToHMS(startMs)}-${msToHMS(endMs)} ` : '';
    const topicLabel = topic ? `[${topic}] ` : '';
    const speaker = options.speakers?.get(monologue.speakerId) ?? monologue.speakerId;
    lines.push(`${timeLabel}${topicLabel}${speaker}: ${text}`);
  }

  let transcriptText = lines.join('\n');
  if (options.maxChars && transcriptText.length > options.maxChars) {
    transcriptText = transcriptText.slice(0, options.maxChars) + TRUNCATION_MARKER;
  }

  return {
    callId: call.callId,
    transcriptText,
    segmentCount: segments.length,
    segmentsJson: JSON.stringify(segments),
  };
}

/** The whole Code step. CRM resolution runs first, so a call with no usable record fails before parsing. */
export function prepareCall(input: {
  crmIds: string | string[] | null | undefined;
  transcriptResponse: string | GongTranscriptResponse;
  options?: TranscriptOptions;
}): CrmRecordRef & FormattedTranscript {
  const record = resolveCrmRecord(input.crmIds);
  return { ...record, ...formatTranscript(input.transcriptResponse, input.options) };
}
