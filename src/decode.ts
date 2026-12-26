import { decodeBase64 } from './base64.ts';
import { decodeCron } from './cron.ts';
import { decodeJwt } from './jwt.ts';
import { decodeTimestamp } from './timestamp.ts';
import type { Context, Decoded, Kind } from './types.ts';

type Decoder = (line: string, column: number, context: Context) => Decoded | undefined;

/** Timestamps and cron expressions are short, so only this much around the cursor is searched. */
const WINDOW = 250;

const windowed = (decoder: Decoder): Decoder => (line, column, context) => {
  const offset = Math.max(0, column - WINDOW);
  const result = decoder(line.slice(offset, column + WINDOW), column - offset, context);
  return result && { ...result, start: result.start + offset, end: result.end + offset };
};

/** Most specific first: a JWT is also valid base64. */
const DECODERS: [Kind, Decoder][] = [
  ['jwt', decodeJwt],
  ['cron', windowed(decodeCron)],
  ['timestamp', windowed(decodeTimestamp)],
  ['base64', decodeBase64],
];

/** Decodes whatever sits at the given column of a line. */
export function decodeAt(line: string, column: number, context: Context, isEnabled: (kind: Kind) => boolean): Decoded | undefined {
  for (const [kind, decoder] of DECODERS) {
    const result = isEnabled(kind) ? decoder(line, column, context) : undefined;
    if (result) return result;
  }
  return undefined;
}
