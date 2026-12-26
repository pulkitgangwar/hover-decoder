import { formatDate, formatRelative } from './time.ts';
import type { Context, Decoded } from './types.ts';

const TIMESTAMP = /(?<![\w.])(?:(\d{10})(\.\d{1,9})?|\d{13}|\d{16}|\d{19})n?(?!\w|\.\d)/g;
const UNITS: Record<number, string> = { 10: 'seconds', 13: 'milliseconds', 16: 'microseconds', 19: 'nanoseconds' };
const MAX_MS = Date.UTC(2100, 0, 1);
/** Integer limits (2^30 and 2^31, and one less than each) that happen to have ten digits. */
const LIMITS = new Set(['1073741823', '1073741824', '2147483647', '2147483648']);

export function decodeTimestamp(line: string, column: number, context: Context): Decoded | undefined {
  for (const match of line.matchAll(TIMESTAMP)) {
    const start = match.index;
    const end = start + match[0].length;
    if (column < start || column > end) continue;

    const text = match[0].replace('n', '');
    const unit = UNITS[text.split('.')[0]!.length]!;
    // In every unit the first 13 digits are the milliseconds. Slicing avoids rounding errors.
    const date = new Date(Number(text.replace('.', '').padEnd(13, '0').slice(0, 13)));
    // The digit counts already rule out dates before September 2001.
    if (text.startsWith('0') || LIMITS.has(text) || date.getTime() >= MAX_MS) return undefined;
    return {
      kind: 'timestamp',
      title: `Unix timestamp (${unit})`,
      start,
      end,
      rows: [
        ['Local', formatDate(date, context.localZone)],
        ['UTC', formatDate(date, 'UTC')],
        ['ISO 8601', date.toISOString()],
        ['Relative', formatRelative(date, context.now)],
      ],
      sections: [],
      notes: [],
      copy: { label: 'Copy ISO date', text: date.toISOString() },
    };
  }
  return undefined;
}
