import { decodeBytes, readableText, runAt } from './base64.ts';
import { formatJson, parseJson } from './json.ts';
import { formatDate, formatRelative } from './time.ts';
import type { Context, Decoded } from './types.ts';

// Three parts for a signed token, five for an encrypted one.
const TOKEN = /(?<![\w-])eyJ[\w-]+\.(?:[\w-]*\.[\w-]+\.[\w-]+\.[\w-]+|[\w-]+\.[\w-]*)/g;
const TIME_CLAIMS: [string, string][] = [
  ['iat', 'Issued'], ['auth_time', 'Signed in'], ['nbf', 'Valid from'], ['exp', 'Expires'],
];

function decodePart(part: string): { text: string; value: Record<string, unknown> } | undefined {
  const bytes = decodeBytes(part);
  const text = bytes && readableText(bytes);
  const value = text && parseJson(text);
  return value && !Array.isArray(value) ? { text, value } : undefined;
}

function claimDate(value: unknown): Date | undefined {
  const date = new Date(typeof value === 'number' ? value * 1000 : NaN);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

export function decodeJwt(line: string, column: number, context: Context): Decoded | undefined {
  const run = runAt(line, column, /[\w.-]/);
  for (const match of line.slice(run.start, run.end).matchAll(TOKEN)) {
    const start = run.start + match.index;
    const end = start + match[0].length;
    if (column < start || column > end) continue;

    const parts = match[0].split('.');
    const header = decodePart(parts[0]!);
    if (!header || typeof header.value.alg !== 'string') return undefined;
    const base = { kind: 'jwt' as const, start, end };
    // Kept on one line because the title already names the algorithm.
    const headerSection = { label: 'Header', language: 'json', text: header.text };
    if (parts.length === 5) {
      return {
        ...base,
        title: 'Encrypted JWT',
        rows: [],
        sections: [headerSection],
        notes: ['The payload is encrypted and needs a key to read.'],
        copy: { label: 'Copy header', text: headerSection.text },
      };
    }

    const payload = decodePart(parts[1]!);
    if (!payload) return undefined;
    const expires = claimDate(payload.value.exp);
    const validFrom = claimDate(payload.value.nbf);
    const state = expires && expires <= context.now ? ' - expired'
      : validFrom && validFrom > context.now ? ' - not valid yet' : '';
    const formatted = formatJson(payload.text);
    return {
      ...base,
      title: `JWT (${header.value.alg})${state}`,
      rows: TIME_CLAIMS.flatMap(([claim, label]): [string, string][] => {
        const date = claimDate(payload.value[claim]);
        return date ? [[label, `${formatDate(date, context.localZone)} (${formatRelative(date, context.now)})`]] : [];
      }),
      sections: [{ label: 'Payload', language: 'json', text: formatted }, headerSection],
      notes: ['The signature has not been verified.'],
      copy: { label: 'Copy payload', text: formatted },
    };
  }
  return undefined;
}
