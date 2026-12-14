import type {
  DomainSnapshot,
  Fact,
  HealthRecord,
  Investigation,
  Language,
  Report,
  SleepCandidate,
  SleepScope,
} from '../shared/types.js';
import {
  feelings,
  type Feeling,
  type Interval,
  type NightMetrics,
  type NightRow,
  type PastNight,
  type Stage,
} from '../shared/night.js';
import { reportsForEpisode } from '../shared/episode.js';
import strings from '../renderer/strings.json' with { type: 'json' };

const minute = 60_000;
const pad = (n: number) => String(n).padStart(2, '0');
export const dateOf = (iso: string) => iso.slice(0, 10);
export const clockOf = (iso: string) => (iso.length === 5 ? iso : iso.slice(11, 16));
export const addDays = (date: string, n: number) =>
  new Date(Date.parse(dateOf(date)) + n * 86_400_000).toISOString().slice(0, 10);
export const localDate = (now: Date) => `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
export const validNight = (date: string) =>
  /^\d{4}-\d\d-\d\d$/.test(date) && Number.isFinite(Date.parse(date)) && addDays(date, 0) === date;
export function dateParts(id: string, language: Language) {
  const date = new Date(dateOf(id));
  const format = strings[language].format;
  const day = date.getUTCDate(),
    index = date.getUTCMonth();
  const month = format.months[index],
    weekday = format.weekdays[(date.getUTCDay() + 6) % 7];
  const shortDay = language === 'zh' ? day + '日' : String(day);
  return {
    weekday,
    day,
    month,
    monthLong: format.monthsLong[index],
    shortDay,
    date: language === 'zh' ? month + shortDay : month + ' ' + day,
  };
}
export function nightLabel(
  id: string,
  language: Language = 'zh',
  form: 'night' | 'short' | 'date' | 'nap' = 'night'
) {
  const { weekday, shortDay, date } = dateParts(id, language);
  if (form === 'short') return language === 'zh' ? `${shortDay} 周${weekday}` : `${weekday} ${shortDay}`;
  if (language === 'zh') return `${date} 周${weekday}${form === 'nap' ? '午睡' : form === 'night' ? '晚' : ''}`;
  return `${weekday}${form === 'date' ? '' : ' ' + form}, ${date}`;
}
export function formatDuration(minutes: number, language: Language = 'zh', short = false) {
  const total = Math.round(Math.abs(minutes)),
    h = Math.floor(total / 60),
    m = total % 60;
  const units = strings[language].format;
  return [h ? `${h} ${units.unitHour}` : '', m || !h ? `${m} ${h || short ? units.unitMinShort : units.unitMin}` : '']
    .filter(Boolean)
    .join(' ');
}
export function formatClock(min18: number) {
  const minutes = (((Math.round(min18) + 1080) % 1440) + 1440) % 1440;
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}
export function timeName(clock: string, language: Language) {
  const h = Number(clock.slice(0, 2));
  return language === 'zh' && clock.endsWith(':00') && h <= 12
    ? ['零', '一', '两', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'][h] + '点'
    : clock;
}
export const min18 = (iso: string) => {
  const [hour, minutes] = clockOf(iso).split(':').map(Number);
  return ((hour + 6) % 24) * 60 + minutes;
};
export function atOffset(ms: number, example: string) {
  const offset = example.match(/[+-]\d\d:\d\d$/)?.[0] ?? '+00:00';
  const shift = (Number(offset.slice(1, 3)) * 60 + Number(offset.slice(4))) * (offset[0] === '+' ? 1 : -1);
  return new Date(ms + shift * minute).toISOString().slice(0, -1) + offset;
}
export const duration = ({ start, end }: Interval) => (Date.parse(end) - Date.parse(start)) / minute;
const sumMinutes = (spans: Interval[]) => Math.round(spans.reduce((n, span) => n + duration(span), 0));

/** Sweep boundaries once. Do not distribute missing minutes over the neighbouring stages.
 * Overlapping different sleep stages count once as asleep without an invented stage.
 * Conflicting awake and asleep samples leave a gap. */
export function normalizeStages(input: readonly Stage[], range?: Interval): Stage[] {
  const events: { ms: number; stage: Stage['stage']; count: number; iso: string }[] = [];
  const from = range ? Date.parse(range.start) : -Infinity;
  const to = range ? Date.parse(range.end) : Infinity;
  for (const { start, end, stage } of input) {
    const a = Math.max(from, Date.parse(start)),
      b = Math.min(to, Date.parse(end));
    if (!(b > a)) continue;
    events.push(
      { ms: a, stage, count: 1, iso: a === from ? range!.start : start },
      { ms: b, stage, count: -1, iso: b === to ? range!.end : end }
    );
  }
  events.sort((a, b) => a.ms - b.ms);
  const active = new Set<Stage['stage']>(),
    counts = new Map<Stage['stage'], number>();
  const output: Stage[] = [];
  let prev = events[0];
  for (const event of events) {
    if (event.ms > prev.ms && active.size && !(active.has('awake') && active.size > 1)) {
      const specific = [...active].filter(stage => stage !== 'unspecified');
      const stage = specific.length === 1 ? specific[0] : 'unspecified';
      const last = output.at(-1);
      if (last?.stage === stage && Date.parse(last.end) === prev.ms) last.end = event.iso;
      else output.push({ stage, start: prev.iso, end: event.iso });
    }
    const count = (counts.get(event.stage) ?? 0) + event.count;
    counts.set(event.stage, count);
    if (count) active.add(event.stage);
    else active.delete(event.stage);
    prev = event;
  }
  return output;
}
export function wakeEvents(stages: Stage[]) {
  const first = stages.findIndex(s => s.stage !== 'awake');
  const last = stages.findLastIndex(s => s.stage !== 'awake');
  return first < 0 ? [] : stages.slice(first + 1, last).filter(s => s.stage === 'awake');
}
export const longestWake = (stages: Stage[]) => wakeEvents(stages).sort((a, b) => duration(b) - duration(a))[0];

export function nightMetrics(input: readonly Stage[], inBed?: Interval): NightMetrics {
  const stages = normalizeStages(input, inBed);
  const range = inBed ?? (stages.length ? { start: stages[0].start, end: stages.at(-1)!.end } : undefined);
  if (!range || !(duration(range) > 0)) return {};
  const bedMin18 = min18(range.start);
  const value = {
    inBed: Math.round(duration(range)),
    bedMin18,
    wakeMin18: min18(range.end) + (min18(range.end) <= bedMin18 ? 1440 : 0),
  };
  if (!stages.length) return value;
  const wakes = wakeEvents(stages);
  const byStage = (stage: Stage['stage']) => sumMinutes(stages.filter(s => s.stage === stage));
  const asleep = stages.filter(s => s.stage !== 'awake');
  const onlyUnspecified = asleep.every(s => s.stage === 'unspecified');
  return {
    ...value,
    ...(asleep.length ? { asleep: sumMinutes(asleep) } : {}),
    awake: byStage('awake'),
    onset: stages[0].stage === 'awake' ? Math.round(duration(stages[0])) : 0,
    finalAwake: stages.length > 1 && stages.at(-1)?.stage === 'awake' ? Math.round(duration(stages.at(-1)!)) : 0,
    waso: sumMinutes(wakes),
    awakenings: wakes.length,
    longestAwake: Math.round(Math.max(0, ...wakes.map(duration))),
    ...(!onlyUnspecified ? { deep: byStage('deep'), core: byStage('core'), rem: byStage('rem') } : {}),
  };
}
export const mean = (values: number[]) =>
  values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : undefined;
export function fromRecords(
  id: string,
  source: string,
  range: Interval,
  records: HealthRecord[],
  language: Language,
  scope: SleepScope = 'main'
): NightRow {
  const from = Date.parse(range.start),
    to = Date.parse(range.end);
  const all = records.filter(r => r.source === source && Date.parse(r.start) <= to && Date.parse(r.end) >= from);
  const sleep = all.filter(r => r.type === 'sleep' && Date.parse(r.start) < to && Date.parse(r.end) > from);
  const stages = normalizeStages(
    sleep
      .filter(r => r.value !== 'inBed')
      .map(r => ({ stage: r.value as Stage['stage'], start: r.start, end: r.end })),
    range
  );
  const base = { id, label: nightLabel(id, language, scope === 'nap' ? 'nap' : 'night'), scope, said: [] };
  if (!sleep.length) return { ...base, kind: 'none' };
  const row: NightRow = {
    ...base,
    kind: stages.length ? 'stages' : 'inBedOnly',
    source,
    stages,
    range,
    bed: clockOf(range.start),
    wake: clockOf(range.end),
    ...nightMetrics(stages, range),
  };
  if (!stages.length) return row;
  const samples = (type: HealthRecord['type'], units: string[]) =>
    all.filter(
      r =>
        r.type === type && Date.parse(r.start) >= from && typeof r.value === 'number' && units.includes(r.unit ?? '')
    );
  const hr = samples('heartRate', ['bpm', 'count/min']).map(r => ({ time: r.start, bpm: Number(r.value) }));
  if (hr.length) {
    row.heartRate = hr;
    row.heartRateAvg = mean(hr.map(p => p.bpm));
    row.heartRateMin = Math.round(Math.min(...hr.map(p => p.bpm)));
  }
  row.hrvMs = mean(samples('hrv', ['ms']).map(r => Number(r.value)));
  row.respiratoryRate = mean(samples('respiratoryRate', ['count/min']).map(r => Number(r.value)));
  row.oxygenSaturation = mean(
    samples('oxygenSaturation', ['%'])
      .filter(r => Number(r.value) <= 1)
      .map(r => Number(r.value) * 100)
  );
  return row;
}

export function parseFeeling(value: unknown): Feeling | undefined {
  return feelings.find(f => value === f || value === strings.zh.today[f] || value === strings.en.today[f]);
}
export function factText(fact: Pick<Fact, 'value' | 'topic' | 'uncertainty'>, language: Language) {
  const feeling = fact.topic === 'recovery' && parseFeeling(fact.value);
  return feeling ? strings[language].today[feeling] : (fact.uncertainty?.original ?? String(fact.value ?? ''));
}
export function withAnswers(row: NightRow, facts: Fact[], language: Language, previous: Fact[] = []): NightRow {
  const answers = facts.filter(f => f.scope === 'sleep' && factText(f, language));
  const said = answers.map(f => {
    const old = previous.find(p => p.scope === f.scope && p.topic === f.topic);
    const text = factText(f, language),
      before = old && factText(old, language);
    return { topic: f.topic, text, ...(before && before !== text ? { previous: before } : {}) };
  });
  const feeling = parseFeeling(answers.find(f => f.topic === 'recovery')?.value);
  return {
    ...row,
    kind: row.kind === 'none' && said.length ? 'saidOnly' : row.kind,
    feeling,
    said,
    recalledSleep: said.find(f => f.topic === 'sleep_duration_hours')?.text,
  };
}

/** datetime-local represents the wall clock shown on the importing device. Keep that
 * device's offsets even when a person opens a travel record in another time zone. */
export function sourceRange(range: Interval, candidate?: Interval): Interval {
  function clock(value: string, original?: string) {
    if (!original || /(?:Z|[+-]\d\d:\d\d)$/.test(value)) return value;
    return value + (original.match(/(?:Z|[+-]\d\d:\d\d)$/)?.[0] ?? '');
  }
  return { start: clock(range.start, candidate?.start), end: clock(range.end, candidate?.end) };
}
export function matchingSources(range: Interval, candidates: SleepCandidate[]) {
  const matches = new Map<string, Interval>();
  for (const c of candidates) {
    if (matches.has(c.source)) continue;
    const adjusted = sourceRange(range, c);
    if (Date.parse(c.start) < Date.parse(adjusted.end) && Date.parse(c.end) > Date.parse(adjusted.start)) {
      matches.set(c.source, adjusted);
    }
  }
  return matches;
}
export function candidateScope(c: Interval): SleepScope {
  const hour = Number(clockOf(c.start).slice(0, 2));
  return hour >= 9 && hour < 18 && duration(c) < 240 ? 'nap' : 'main';
}
export function nightDate(range: Interval, scope: SleepScope = 'main') {
  return scope === 'main' && Number(clockOf(range.start).slice(0, 2)) < 12
    ? addDays(range.start, -1)
    : dateOf(range.start);
}
export const candidateNight = (c: SleepCandidate) => c.row?.id ?? nightDate(c, candidateScope(c));
export function bestCandidate(candidates: SleepCandidate[], id: string) {
  const watch = (c: SleepCandidate) => Number(/watch|手表/i.test(c.source));
  return candidates
    .filter(c => candidateNight(c) === id)
    .sort((a, b) => watch(b) - watch(a) || b.asleepMinutes - a.asleepMinutes || duration(b) - duration(a))[0];
}
/** An old import must not make the morning prompt stick to a past date.
 * Before 04:00 use the last completed night unless an earlier wake is recorded. */
export function currentNight(now: Date | string, candidates: SleepCandidate[]) {
  const date = typeof now === 'string' ? dateOf(now) : localDate(now);
  const hour = typeof now === 'string' ? Number(clockOf(now).slice(0, 2)) : now.getHours();
  const last = addDays(date, -1);
  const ms = new Date(now).getTime();
  const main = candidates.filter(c => (c.row?.scope ?? candidateScope(c)) === 'main' && candidateNight(c) === last);
  if (main.some(c => Date.parse(c.end) <= ms)) return last;
  return hour < 4 || main.some(c => Date.parse(c.start) <= ms && Date.parse(c.end) > ms) ? addDays(last, -1) : last;
}
export const investigationNight = (i: Investigation) =>
  i.night ?? (i.start && i.end ? nightDate({ start: i.start, end: i.end }, i.scope) : addDays(i.createdAt, -1));
export function pastNights(
  investigations: Investigation[],
  candidates: SleepCandidate[],
  reports: Report[],
  language: Language = 'zh'
) {
  const results = new Map<string, PastNight>();
  const grouped = new Map<string, SleepCandidate[]>();
  for (const c of candidates) {
    const id = candidateNight(c);
    if (!grouped.has(id)) grouped.set(id, []);
    grouped.get(id)!.push(c);
  }
  for (const [id, group] of grouped) {
    const c = bestCandidate(group, id)!;
    const scope = c.row?.scope ?? candidateScope(c);
    results.set(id, {
      id,
      scope,
      candidateId: c.id,
      row: c.row ?? { id, label: nightLabel(id, language), kind: 'none', said: [] },
    });
  }
  for (const i of [...investigations].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    const id = investigationNight(i);
    const report = reportsForEpisode(reports, i).sort((a, b) => b.revision - a.revision)[0];
    const sameNight = grouped.get(id) ?? [];
    const candidate =
      sameNight.find(
        c =>
          c.source === i.source &&
          Date.parse(c.start) === Date.parse(i.start ?? '') &&
          Date.parse(c.end) === Date.parse(i.end ?? '')
      ) ?? bestCandidate(sameNight, id);
    const row = report?.nightRow ??
      candidate?.row ?? { id, label: nightLabel(id, language), kind: 'none' as const, said: [] };
    results.set(id, {
      id,
      scope: i.scope,
      candidateId: candidate?.id,
      investigationId: i.id,
      reportId: report?.id,
      row,
    });
  }
  return [...results.values()].sort(
    (a, b) =>
      dateOf(b.id).localeCompare(dateOf(a.id)) ||
      Number(a.scope === 'nap') - Number(b.scope === 'nap') ||
      b.id.localeCompare(a.id)
  );
}
export type Launch =
  | { page: 'broken' | 'today' | 'first' }
  | { page: 'resume' | 'night'; id: string }
  | { page: 'checkin'; report: Pick<Report, 'id' | 'action'> };
export function launchDecision(state: DomainSnapshot & { recovery?: unknown }, now: Date | string): Launch {
  if (state.recovery) return { page: 'broken' };
  const night = currentNight(now, state.candidates);
  const current = state.investigations.find(i => investigationNight(i) === night && i.scope === 'main');
  if (current) {
    const hasResult = reportsForEpisode(state.reports, current).length > 0;
    return {
      page: hasResult && current.step !== 'questions' && current.step !== 'record' ? 'night' : 'resume',
      id: current.id,
    };
  }
  const previousNight = addDays(night, -1);
  const planned = state.plannedActions?.find(p => p.night === previousNight);
  if (planned && !planned.checkin) return { page: 'checkin', report: planned };
  const previous = state.investigations.find(i => investigationNight(i) === previousNight && i.scope === 'main');
  const versions = state.reports.filter(r => r.investigationId === previous?.id);
  const response = state.feedback.findLast(f => versions.some(r => r.id === f.reportId));
  const accepted = versions.find(r => r.id === response?.reportId);
  if (!planned && accepted && response?.choice === 'accepted') return { page: 'checkin', report: accepted };
  return {
    page: state.investigations.length || state.candidates.length || state.sleepReports?.length ? 'today' : 'first',
  };
}
