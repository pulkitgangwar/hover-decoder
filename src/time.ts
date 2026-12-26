/** Formats like `Sat, 26 Dec 2026, 14:30:00 GMT+5:30`, which reads the same in every locale. */
export function formatDate(date: Date, timeZone?: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit', timeZoneName: 'short', timeZone,
  }).format(date);
}

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 31_536_000], ['month', 2_629_800], ['day', 86_400], ['hour', 3600], ['minute', 60], ['second', 1],
];

export function formatRelative(date: Date, now: Date): string {
  const seconds = Math.round((date.getTime() - now.getTime()) / 1000);
  if (seconds === 0) return 'now';
  const [unit, size] = UNITS.find(([, length]) => Math.abs(seconds) >= length)!;
  return new Intl.RelativeTimeFormat('en').format(Math.round(seconds / size), unit);
}
