export type Kind = 'timestamp' | 'cron' | 'jwt' | 'base64';

export interface Section {
  /** Language used to highlight the text. */
  language: string;
  text: string;
  label?: string;
}

/** The result of decoding one span of a line. */
export interface Decoded {
  kind: Kind;
  title: string;
  /** Span of the source text in the line. */
  start: number;
  end: number;
  rows: [label: string, value: string][];
  sections: Section[];
  notes: string[];
  copy: { label: string; text: string };
}

export interface Context {
  now: Date;
  /** Time zone for local times. Defaults to the system zone. */
  localZone?: string;
  /** Time zone that cron schedules run in. */
  cronZone: string;
}
