import { formatJson, parseJson } from './json.ts';
import type { Decoded } from './types.ts';

const MIN_LENGTH = 8;
/** Unpadded strings shorter than this are more often ordinary words than base64. */
const MIN_UNPADDED_LENGTH = 16;
/** Below this length an attribute or assignment such as `binding=` can pass for padded base64. */
const MIN_UNAMBIGUOUS_LENGTH = 24;
/** Longest run scanned to either side of the cursor. Covers embedded images of about 1 MB. */
const MAX_SCAN = 1_500_000;

/** Any character of either the base64 or the base64url alphabet. */
const CHARACTER = /[\w+/-]/;

const SIGNATURES: [string, RegExp][] = [
  ['PNG image', /^89504e470d0a1a0a/],
  ['JPEG image', /^ffd8ff/],
  ['GIF image', /^47494638(37|39)61/],
  ['WebP image', /^52494646.{8}57454250/],
  ['PDF document', /^255044462d/],
  ['ZIP archive', /^504b0304/],
  ['Gzip data', /^1f8b08/],
  ['WebAssembly module', /^0061736d01000000/],
];

/** Finds the run of characters around the cursor that all match the pattern. */
export function runAt(line: string, column: number, pattern: RegExp): { start: number; end: number } {
  let start = column;
  let end = column;
  while (start > 0 && column - start < MAX_SCAN && pattern.test(line[start - 1]!)) start--;
  while (end < line.length && end - column < MAX_SCAN && pattern.test(line[end]!)) end++;
  return { start, end };
}

/** Decodes base64 or base64url strictly, returning undefined for anything malformed. */
export function decodeBytes(text: string): Buffer | undefined {
  const body = text.replace(/=+$/, '');
  const padding = text.length - body.length;
  if (!/^(?:[A-Za-z0-9+/]+|[A-Za-z0-9_-]+)$/.test(body) || body.length % 4 === 1) return undefined;
  if (padding > 0 && (padding > 2 || text.length % 4 !== 0)) return undefined;
  const bytes = Buffer.from(body, 'base64url');
  // Real encoders leave unused trailing bits at zero, so a mismatch means this is not base64.
  const normalized = body.replaceAll('+', '-').replaceAll('/', '_');
  return bytes.toString('base64url') === normalized ? bytes : undefined;
}

/** Returns the bytes as text, or undefined if they are not something a person would read. */
export function readableText(bytes: Uint8Array): string | undefined {
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return undefined;
  }
  return /[^\P{C}\t\n\r\p{Cf}]/u.test(text) || !text.trim() ? undefined : text;
}

function decode(text: string, start: number, end: number, isSelected: boolean): Decoded | undefined {
  const isPadded = text.endsWith('=');
  if (text.length < MIN_LENGTH || /^\d+$/.test(text)) return undefined;
  if (!isPadded && !isSelected && text.length < MIN_UNPADDED_LENGTH) return undefined;
  const bytes = decodeBytes(text);
  if (!bytes) return undefined;

  const size = bytes.length < 1024 ? `${bytes.length} bytes` : `${(bytes.length / 1024).toFixed(1)} KB`;
  const base = { kind: 'base64' as const, start, end, notes: [] };
  const signature = SIGNATURES.find(([, pattern]) => pattern.test(bytes.toString('hex', 0, 12)));
  if (signature) {
    return {
      ...base,
      title: 'Base64',
      rows: [['Contains', signature[0]], ['Size', size]],
      sections: [],
      copy: { label: 'Copy hex', text: bytes.toString('hex') },
    };
  }

  const decoded = readableText(bytes);
  if (decoded === undefined) return undefined;
  // Short identifiers can decode to stray non-Latin characters by chance.
  if (text.length < (isPadded ? 16 : 32) && /[^\x00-\x7f]/.test(decoded)) return undefined;
  const isJson = parseJson(decoded) !== undefined;
  return {
    ...base,
    title: isJson ? 'Base64 (JSON)' : 'Base64',
    rows: [],
    sections: [isJson ? { language: 'json', text: formatJson(decoded) } : { language: 'text', text: decoded }],
    copy: { label: 'Copy decoded text', text: decoded },
  };
}

export function decodeBase64(line: string, column: number): Decoded | undefined {
  // Step back over trailing padding so that hovering on = works too.
  let anchor = column;
  if (!CHARACTER.test(line[column] ?? '')) {
    while (anchor > 0 && column - anchor < 2 && line[anchor - 1] === '=') anchor--;
  }
  const { start, end } = runAt(line, anchor, CHARACTER);
  const padding = /^={0,2}/.exec(line.slice(end, end + 2))![0].length;
  if (column > end + padding) return undefined;
  if (padding > 0 && end - start < MIN_UNAMBIGUOUS_LENGTH) {
    const next = line[end + padding] ?? '';
    const startsWord = start === 0 || /\s/.test(line[start - 1]!);
    // Covers a=b, a==1, a={b} and a="b".
    if (/[\w={([$]/.test(next) || (startsWord && /["'`]/.test(next))) return undefined;
  }
  return decode(line.slice(start, end + padding), start, end + padding, false);
}

/** Decodes exactly what the user selected, which may be wrapped over several lines. */
export function decodeSelection(text: string): Decoded | undefined {
  return decode(text.replace(/\s+/g, ''), 0, text.length, true);
}
