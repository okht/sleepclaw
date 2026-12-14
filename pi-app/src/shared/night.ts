import type { Language, SleepScope } from './types.js';

export const feelings = ['very_tired', 'a_bit_tired', 'okay', 'refreshed'] as const;
export type Feeling = (typeof feelings)[number];
export type Checkin = 'helped' | 'unhelpful' | 'later';
export type PlannedAction = { id: string; night: string; action: string; checkin?: Checkin };
export type Interval = { start: string; end: string };
export interface Stage extends Interval {
  stage: 'awake' | 'core' | 'deep' | 'rem' | 'unspecified';
}
export interface HeartPoint {
  time: string;
  bpm: number;
}
export interface NightMetrics {
  inBed?: number;
  bedMin18?: number;
  wakeMin18?: number;
  asleep?: number;
  awake?: number;
  onset?: number;
  waso?: number;
  awakenings?: number;
  longestAwake?: number;
  finalAwake?: number;
  deep?: number;
  core?: number;
  rem?: number;
  heartRateAvg?: number;
  heartRateMin?: number;
  hrvMs?: number;
  respiratoryRate?: number;
  oxygenSaturation?: number;
}
export interface NightRow extends NightMetrics {
  /** Local night date (YYYY-MM-DD). Separate daytime episodes have a suffix. */
  id: string;
  label: string;
  scope?: SleepScope;
  kind: 'stages' | 'inBedOnly' | 'saidOnly' | 'none';
  source?: string;
  bed?: string;
  wake?: string;
  feeling?: Feeling;
  said: Array<{ topic: string; text: string; previous?: string }>;
  recalledSleep?: string;
  tried?: { action: string; checkin?: Checkin };
  stages?: Stage[];
  heartRate?: HeartPoint[];
  range?: Interval;
}
export interface PastNight {
  id: string;
  scope: SleepScope;
  investigationId?: string;
  candidateId?: string;
  reportId?: string;
  row: NightRow;
}
export interface Averages {
  asleep?: number;
  deep?: number;
  awake?: number;
  onset?: number;
  waso?: number;
  bedMin18?: number;
  wakeMin18?: number;
  nightsWithStages: number;
  nightsWithTimes: number;
}
export type DeltaKey = 'asleep' | 'deep' | 'awake' | 'onset' | 'bed' | 'wake';
export interface Comparison {
  id: string;
  kind: 'bedtimeSplit' | 'factor' | 'split' | 'tried' | 'previous';
  metric: 'asleep' | 'waso' | 'onset' | 'awake' | 'deep';
  groups: Array<{ label: string; nights: string[]; value: number }>;
  clock?: string;
}
export interface ReportFacts {
  language: Language;
  range: { first: string; last: string; nights: number };
  nights: NightRow[];
  averages: Averages;
  previous?: { first: string; last: string; averages: Averages; count: number };
  delta?: Partial<Record<DeltaKey, number>>;
  comparisons: Comparison[];
  coverage: { sources: string[]; stageNights: string[]; inBedOnly: string[]; saidOnly: string[]; none: string[] };
}
export interface ReportWriting {
  headline: string;
  subline: string;
  findings: { title: string; text: string; comparison?: string; focus?: Interval }[];
  next: { title: string; reason?: string; tryTonight: boolean }[];
}
export interface SleepReport {
  id: string;
  createdAt: string;
  language: Language;
  nightIds: string[];
  facts: ReportFacts;
  writing?: ReportWriting;
  model?: string;
  status: 'complete' | 'local' | 'failed';
  inputHash: string;
  changed?: number;
}
export type Appearance = 'system' | 'light' | 'dark';
export interface Recovery {
  backupAt?: string;
}
export type UndoItem = { kind: 'night' | 'report'; id: string; label: string; expires: number };
