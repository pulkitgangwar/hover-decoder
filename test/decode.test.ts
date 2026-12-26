import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { decodeSelection } from '../src/base64.ts';
import { decodeAt } from '../src/decode.ts';
import { formatJson } from '../src/json.ts';
import { formatRelative } from '../src/time.ts';
import type { Context } from '../src/types.ts';

const context: Context = { now: new Date('2026-12-26T09:00:00Z'), localZone: 'Asia/Kolkata', cronZone: 'UTC' };

/** Decodes at the position marked with ^ in the line, which is removed first. */
function hover(marked: string, overrides: Partial<Context> = {}) {
  const column = marked.indexOf('^');
  assert.notEqual(column, -1, 'missing ^ marker');
  return decodeAt(marked.replace('^', ''), column, { ...context, ...overrides }, () => true);
}
const b64 = (text: string | Buffer) => Buffer.from(text).toString('base64');
const b64url = (value: unknown) => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url');
function jwt(payload: unknown, header: unknown = { alg: 'HS256', typ: 'JWT' }): string {
  const body = `${b64url(header)}.${b64url(payload)}`;
  return `${body}.${createHmac('sha256', 'test').update(body).digest('base64url')}`;
}

test('timestamp: all units resolve to the same moment', () => {
  for (const [text, unit] of [
    ['1700000000', 'seconds'], ['1700000000000', 'milliseconds'],
    ['1700000000000000', 'microseconds'], ['1700000000000000000', 'nanoseconds'],
  ]) {
    const result = hover(`"exp": ^${text},`);
    assert.equal(result?.title, `Unix timestamp (${unit})`);
    assert.deepEqual(result?.rows, [
      ['Local', 'Wed, 15 Nov 2023, 03:43:20 GMT+5:30'],
      ['UTC', 'Tue, 14 Nov 2023, 22:13:20 UTC'],
      ['ISO 8601', '2023-11-14T22:13:20.000Z'],
      ['Relative', '3 years ago'],
    ]);
  }
});

test('timestamp: fractions, BigInt suffixes and position', () => {
  assert.equal(hover('t = 17000^00000.123')?.copy.text, '2023-11-14T22:13:20.123Z');
  assert.equal(hover('const t = 1700000000000^n;')?.copy.text, '2023-11-14T22:13:20.000Z');
  const result = hover('a 1600000000 b 1700^000000 c');
  assert.deepEqual([result?.start, result?.end], [15, 25]);
  assert.equal(hover('a^ 1700000000'), undefined);
});

test('timestamp: ignores other numbers', () => {
  for (const line of [
    '^123456789', '^17000000001', '^0700000000', '^9999999999', 'id_^1700000000', '0x^1700000000',
    '3.^1700000000', '^2147483647', '^4111111111111111',
  ]) assert.equal(hover(line), undefined, line);
});

test('cron: descriptions and next runs', () => {
  const result = hover("- cron: '*/15 9-17 ^* * 1-5'");
  assert.equal(result?.title, 'Every 15 minutes, between 09:00 AM and 05:59 PM, Monday through Friday');
  assert.deepEqual(result?.rows, [
    ['Next run', 'Mon, 28 Dec 2026, 09:00:00 UTC (in 2 days)'],
    ['Then', 'Mon, 28 Dec 2026, 09:15:00 UTC (in 2 days)'],
    ['Then', 'Mon, 28 Dec 2026, 09:30:00 UTC (in 2 days)'],
  ]);
});

test('cron: honours the configured time zone', () => {
  assert.match(hover('"0 9 ^* * *"', { cronZone: 'Asia/Kolkata' })!.rows[0]![1], /^Sun, 27 Dec 2026, 09:00:00 GMT\+5:30/);
});

test('cron: finds expressions in the usual places', () => {
  for (const [line, title] of [
    ['0 0 ^* * * /usr/bin/backup --all', 'At 12:00 AM'],
    ['  ^@daily', 'At 12:00 AM'],
    [' * 0 5 ^* * * runs the report', 'At 05:00 AM'],
    ['schedule("*/10 * ^* * * *")', 'Every 10 seconds'],
    ['x = "0 0 ^1 1 1"', 'At 12:00 AM, on day 1 of the month, and on Monday, only in January'],
  ] as const) assert.equal(hover(line)?.title, title, line);
});

test('cron: AWS and Quartz weekdays count from Sunday = 1', () => {
  const aws = hover('cron(0 10 ? ^* 2-6 *)');
  assert.equal(aws?.title, 'At 10:00 AM, Monday through Friday');
  assert.match(aws!.rows[0]![1], /^Mon, 28 Dec 2026, 10:00:00 UTC/);
  const quartz = hover('"0 0 12 ? ^* 2 *"');
  assert.match(quartz!.title, /only on Monday|Monday/);
  assert.match(quartz!.rows[0]![1], /^Mon, 28 Dec 2026, 12:00:00 UTC/);
  assert.match(hover('"0 0 12 ? ^* 2"')!.notes[0]!, /Quartz/);
  assert.deepEqual(hover('cron(0 10 1 ^1 ? 2030)')?.rows, []);
});

test('cron: ignores things that only look like schedules', () => {
  for (const line of [
    '1 2 ^3 4 5', '"10 20 ^30 40 50"', '* * ^* * * * * * * *', '"99 * ^* * *"', '"* * ^* *"',
    '@daily^(args)', 'a * b ^* c * d * e', 'matrix(1 0 ^0 1 0 0)',
  ]) assert.equal(hover(line), undefined, line);
});

test('jwt: payload, claims and expiry', () => {
  const token = jwt({ sub: 'user_1', iat: 1700000000, exp: 1700003600 });
  const result = hover(`Authorization: Bearer ^${token}`);
  assert.equal(result?.title, 'JWT (HS256) - expired');
  assert.deepEqual(result?.rows.map(([label]) => label), ['Issued', 'Expires']);
  assert.equal(result?.sections[0]?.text, '{\n  "sub": "user_1",\n  "iat": 1700000000,\n  "exp": 1700003600\n}');
  assert.deepEqual(result?.notes, ['The signature has not been verified.']);
  assert.equal(result!.end - result!.start, token.length);
});

test('jwt: hovering any part works, and states are correct', () => {
  const token = jwt({ exp: 1900000000 });
  for (let column = 0; column <= token.length; column += 7) {
    assert.equal(decodeAt(token, column, context, () => true)?.title, 'JWT (HS256)');
  }
  assert.equal(hover(`^${jwt({ nbf: 1900000000 })}`)?.title, 'JWT (HS256) - not valid yet');
  assert.equal(hover(`^${b64url({ alg: 'none' })}.${b64url({ sub: 'a' })}.`)?.title, 'JWT (none)');
  const encrypted = hover(`^${b64url({ alg: 'dir', enc: 'A256GCM' })}..aXY.Y2lwaGVy.dGFn`);
  assert.equal(encrypted?.title, 'Encrypted JWT');
  assert.equal(encrypted?.rows.length, 0);
});

test('json: large integers and duplicate keys survive formatting', () => {
  assert.equal(formatJson('{"id":12345678901234567890,"a":[],"b":{"c":"x, {y: \\"z\\"}"},"b":1.0}'),
    '{\n  "id": 12345678901234567890,\n  "a": [],\n  "b": {\n    "c": "x, {y: \\"z\\"}"\n  },\n  "b": 1.0\n}');
});

test('base64: text, JSON, base64url and Unicode', () => {
  assert.equal(hover('x = "aGVs^bG8="')?.sections[0]?.text, 'hello');
  assert.equal(hover('x = "aGVsbG8=^"')?.sections[0]?.text, 'hello');
  assert.equal(hover('KEY=^aGVsbG8gd29ybGQ=')?.sections[0]?.text, 'hello world');
  assert.equal(hover(`"^${b64('{"a":1}')}"`)?.title, 'Base64 (JSON)');
  assert.equal(hover(`"^${b64url('subjects?>_and~more')}"`)?.sections[0]?.text, 'subjects?>_and~more');
  assert.equal(hover(`"^${b64('नमस्ते दुनिया, héllo')}"`)?.sections[0]?.text, 'नमस्ते दुनिया, héllo');
});

test('base64: names known binary formats', () => {
  const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(2040, 0xff)]);
  assert.deepEqual(hover(`url("data:image/png;base64,^${b64(png)}")`)?.rows, [['Contains', 'PNG image'], ['Size', '2.0 KB']]);
});

test('base64: ignores identifiers, hashes, paths and assignments', () => {
  for (const line of [
    'get^ElementById', 'dangerously^SetInnerHTML', 'src/components/^Button/index', 'da39a3ee5e6b^4b0d3255bfef95601890afd80709',
    '^550e8400-e29b-41d4-a716-446655440000', '<A bind^ing={x}', '<A bind^ing="x"', 'if (bind^ing==1)', 'my-long^-kebab-case-name',
  ]) assert.equal(hover(line), undefined, line);
});

test('base64: a selection may be short, unpadded or wrapped', () => {
  assert.equal(hover('"Zm9v^YmFy"'), undefined);
  assert.equal(decodeSelection('Zm9vYmFy')?.sections[0]?.text, 'foobar');
  assert.equal(decodeSelection('aGVsbG8g\n  d29ybGQ=\n')?.sections[0]?.text, 'hello world');
  assert.equal(decodeSelection('not base64!'), undefined);
});

test('disabled decoders are skipped', () => {
  assert.equal(decodeAt('1700000000', 1, context, (kind) => kind !== 'timestamp'), undefined);
});

test('relative times', () => {
  const at = (ms: number) => formatRelative(new Date(context.now.getTime() + ms), context.now);
  assert.deepEqual([at(0), at(-90_000), at(3_600_000), at(-86_400_000 * 40)], ['now', '1 minute ago', 'in 1 hour', '1 month ago']);
  assert.deepEqual([at(-86_400_000 * 365), at(86_400_000 * 1.99)], ['1 year ago', 'in 2 days']);
});

test('awkward input stays fast', () => {
  const lines = [
    'eyJ'.repeat(300_000), 'A'.repeat(1_400_000), '1,'.repeat(5000), '1 '.repeat(5000), '*/1,'.repeat(5000),
    'jan-feb,'.repeat(2000), `"${b64('x'.repeat(900_000))}"`, '='.repeat(100_000), `eyJ${'a.'.repeat(300_000)}`,
  ];
  for (const line of lines) {
    const start = performance.now();
    decodeAt(line, line.length >> 1, context, () => true);
    const elapsed = performance.now() - start;
    assert.ok(elapsed < 1000, `${line.slice(0, 12)} took ${Math.round(elapsed)} ms`);
  }
});
