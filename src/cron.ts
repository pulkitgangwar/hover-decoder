import { CronExpressionParser } from 'cron-parser';
import cronstrue from 'cronstrue';
import { formatDate, formatRelative } from './time.ts';
import type { Context, Decoded } from './types.ts';

const VALUE = '(?:\\d{1,4}|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|sun|mon|tue|wed|thu|fri|sat)';
const ITEM = `(?:\\*|\\?|LW|L(?:-\\d{1,2})?|${VALUE}(?:-${VALUE}|#\\d|[LW])?)(?:/\\d{1,2})?`;
const FIELD = `${ITEM}(?:,${ITEM})*`;
// The lookarounds on * skip decorative rows of asterisks.
const EXPRESSION = new RegExp(
  `(?<![^\\s"'\`(\\[{=:,>|])(?<!\\*[ \\t]+)${FIELD}(?:[ \\t]+${FIELD}){4,6}(?![^\\s"'\`)\\]},;<|])(?![ \\t]+\\*)`, 'gi');
const MACRO = /(?<![\w@.])@(?:yearly|annually|monthly|weekly|daily|midnight|hourly)(?![\w(.])/g;
const NEXT_RUNS = 3;

/** Fields rearranged into the order cron-parser expects: seconds first when present, no year. */
interface Schedule {
  expression: string;
  /** AWS and seven-field Quartz schedules count weekdays from Sunday = 1 instead of 0. */
  sundayIsOne: boolean;
  year: string | undefined;
  note?: string;
}

function readSchedule(source: string, isAws: boolean): Schedule {
  const fields = source.trim().split(/\s+/);
  const isQuartz = fields.length === 7;
  const hasYear = isQuartz || (fields.length === 6 && (isAws || /^\d{4}/.test(fields[5]!)));
  const year = hasYear ? fields.pop() : undefined;
  const sundayIsOne = isAws || isQuartz;
  const weekday = fields.at(-1)!;
  // Quartz and Spring both allow ? with six fields, but number weekdays differently.
  const ambiguous = !sundayIsOne && fields.length === 6 && source.includes('?') && /^\d/.test(weekday);
  if (sundayIsOne) fields[fields.length - 1] = shiftWeekdays(weekday);
  return {
    expression: fields.join(' ').replaceAll('?', '*'),
    sundayIsOne,
    year: year === '*' ? undefined : year,
    note: ambiguous ? 'Read with Sunday = 0, as Spring does. Quartz counts from Sunday = 1.' : undefined,
  };
}

/** Rewrites `2-6` (Sunday = 1) as `1-5` (Sunday = 0), leaving `#n` and `/n` suffixes alone. */
function shiftWeekdays(field: string): string {
  return field
    .split(',')
    .map((item) => item.replace(/^(\d)(?:-(\d))?/, (_, from: string, to?: string) =>
      `${Number(from) - 1}${to ? `-${Number(to) - 1}` : ''}`))
    .join(',');
}

function nextRuns(schedule: Schedule, context: Context): Date[] {
  const interval = CronExpressionParser.parse(schedule.expression, { currentDate: context.now, tz: context.cronZone });
  return interval.take(NEXT_RUNS).map((date) => date.toDate());
}

function describe(source: string, start: number, isAws: boolean, context: Context): Decoded | undefined {
  const isMacro = source.startsWith('@');
  const schedule: Schedule = isMacro
    ? { expression: source, sundayIsOne: false, year: undefined }
    : readSchedule(source, isAws);

  let title: string;
  try {
    title = cronstrue.toString(source, { dayOfWeekStartIndexZero: !schedule.sundayIsOne });
  } catch {
    return undefined;
  }
  const notes = schedule.note ? [schedule.note] : [];
  let runs: Date[] = [];
  if (schedule.year) notes.push('Next runs are not calculated for schedules limited to certain years.');
  else if (/W/i.test(schedule.expression.split(' ').at(-3) ?? '')) notes.push('Next runs are not calculated for W (nearest weekday).');
  else {
    try {
      runs = nextRuns(schedule, context);
    } catch {
      return undefined;
    }
  }
  return {
    kind: 'cron',
    title,
    start,
    end: start + source.length,
    rows: runs.map((date, i) => [
      i === 0 ? 'Next run' : 'Then',
      `${formatDate(date, context.cronZone)} (${formatRelative(date, context.now)})`,
    ]),
    sections: [],
    notes,
    copy: { label: 'Copy description', text: title },
  };
}

export function decodeCron(line: string, column: number, context: Context): Decoded | undefined {
  for (const match of line.matchAll(MACRO)) {
    if (column >= match.index && column <= match.index + match[0].length) {
      return describe(match[0], match.index, false, context);
    }
  }
  // Blank out the leading asterisk of block comment lines so it is not read as a field.
  const text = line.replace(/^(\s+)\*(?=\s)/, '$1 ');
  for (const match of text.matchAll(EXPRESSION)) {
    const start = match.index;
    const end = start + match[0].length;
    if (column < start || column > end) continue;
    const before = text.slice(0, start);
    const isAws = /cron\($/.test(before);
    const isQuoted = /["'`]$/.test(before) && /^["'`]/.test(text.slice(end));
    // Without a wildcard, a row of numbers is only a schedule if something marks it as one.
    if (!/[*?]/.test(match[0]) && !isAws && !isQuoted) continue;
    return describe(match[0], start, isAws, context);
  }
  return undefined;
}
