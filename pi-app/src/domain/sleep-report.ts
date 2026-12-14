import { createHash } from 'node:crypto';
import type { Language } from '../shared/types.js';
import type { Averages, Comparison, DeltaKey, NightRow, ReportFacts } from '../shared/night.js';
import {
  addDays,
  clockOf,
  dateOf,
  dateParts,
  duration,
  formatClock,
  longestWake,
  mean,
  nightLabel,
  timeName,
} from './night.js';
export { renderReportMarkdown } from './report-format.js';

const numeric = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const avg = (rows: NightRow[], k: keyof Averages) => mean(rows.map(r => r[k as keyof NightRow]).filter(numeric));
export function averages(rows: NightRow[]): Averages {
  const staged = rows.filter(r => r.kind === 'stages');
  const timed = rows.filter(r => r.bedMin18 !== undefined && r.wakeMin18 !== undefined);
  return {
    nightsWithStages: staged.length,
    nightsWithTimes: timed.length,
    asleep: avg(staged, 'asleep'),
    deep: avg(staged, 'deep'),
    awake: avg(staged, 'awake'),
    waso: avg(staged, 'waso'),
    onset: avg(staged, 'onset'),
    bedMin18: avg(timed, 'bedMin18'),
    wakeMin18: avg(timed, 'wakeMin18'),
  };
}
function factors(row: NightRow) {
  return new Set(
    row.said
      .filter(f => /^(recent_context|beforeSleep|woke|wake_reason|disturbance)/i.test(f.topic))
      .flatMap(f => f.text.split(/[、,，;；\n]/))
      .map(s => s.trim())
      .filter(s => s && !/^(都没有|记不清|None.*|I don.t remember)$/i.test(s))
  );
}
function compare(facts: ReportFacts, previous: NightRow[]) {
  const { language, nights, comparisons } = facts;
  const zh = language === 'zh';
  const staged = nights.filter(r => r.kind === 'stages' && numeric(r.asleep));
  const groups = (
    id: string,
    kind: Comparison['kind'],
    metric: Comparison['metric'],
    a: NightRow[],
    b: NightRow[],
    labels: string[],
    clock?: string
  ) => {
    const groups = [a, b].map((rows, i) => ({
      label: labels[i],
      nights: rows.map(r => r.id),
      value: avg(rows, metric)!,
    }));
    if (groups.every(g => numeric(g.value)))
      comparisons.push({ id, kind, metric, groups, ...(clock ? { clock } : {}) });
  };
  const split = staged.filter(r => numeric(r.bedMin18)).sort((a, b) => a.bedMin18! - b.bedMin18!);
  if (split.length >= 4) {
    const center = (split.length - 1) / 2;
    const median = (split[Math.floor(center)].bedMin18! + split[Math.ceil(center)].bedMin18!) / 2;
    const early = split.filter(n => n.bedMin18! <= median),
      late = split.filter(n => n.bedMin18! > median);
    groups(
      'bedtime_split',
      'bedtimeSplit',
      'asleep',
      early,
      late,
      zh
        ? [`早睡的 ${early.length} 晚`, `晚睡的 ${late.length} 晚`]
        : [`Earlier ${early.length} nights`, `Later ${late.length} nights`],
      formatClock(median)
    );
  }
  if (staged.length >= 4) {
    const byNight = staged.map(factors);
    for (const factor of new Set(byNight.flatMap(f => [...f]))) {
      const yes = staged.filter((_, i) => byNight[i].has(factor)),
        no = staged.filter((_, i) => !byNight[i].has(factor));
      if (yes.length < 2 || no.length < 2) continue;
      for (const k of ['waso', 'onset', 'asleep'] as const)
        groups(
          `factor_${factor}_${k}`,
          'factor',
          k,
          yes,
          no,
          zh
            ? [`${factor}的 ${yes.length} 晚`, `其他 ${no.length} 晚`]
            : [`${factor}: ${yes.length} nights`, `Other ${no.length} nights`]
        );
    }
  }
  if (nights.length === 1) {
    const row = nights[0],
      stages = row.stages ?? [],
      wake = longestWake(stages);
    if (wake && duration(wake) >= 10 && row.deep !== undefined) {
      const clock = clockOf(wake.start),
        name = timeName(clock, language);
      const before = Math.round(
        stages
          .filter(s => s.stage === 'deep' && Date.parse(s.end) <= Date.parse(wake.start))
          .reduce((n, s) => n + duration(s), 0)
      );
      comparisons.push({
        id: 'longest_awake_split_deep',
        kind: 'split',
        metric: 'deep',
        clock,
        groups: [
          { label: zh ? name + '以前' : 'Before ' + name, nights: [row.id], value: before },
          { label: zh ? name + '以后' : 'After ' + name, nights: [row.id], value: row.deep - before },
        ],
      });
    }
  }
  if (facts.previous)
    for (const key of ['asleep', 'deep', 'awake', 'onset', 'waso'] as const) {
      groups(
        'previous_' + key,
        'previous',
        key,
        staged,
        previous.filter(r => r.kind === 'stages'),
        zh ? ['这次', '前一段'] : ['Selected', 'Previous']
      );
    }
}

/** Selection may be sparse. Compare with the calendar span immediately before the first selected date. */
export function reportFacts(
  all: NightRow[],
  range: string[] | { first: string; last: string },
  language: Language
): ReportFacts {
  const ids = Array.isArray(range) ? new Set(range) : undefined;
  const selected = all.filter(n =>
    Array.isArray(range) ? ids!.has(n.id) : dateOf(n.id) >= range.first && dateOf(n.id) <= range.last
  );
  const nights = selected
    .map(n => ({ ...n, label: nightLabel(n.id, language, n.scope === 'nap' ? 'nap' : 'night') }))
    .sort((a, b) => a.id.localeCompare(b.id));
  if (!nights.length) throw new Error('NO_NIGHTS_SELECTED');
  const first = dateOf(nights[0].id),
    last = dateOf(nights.at(-1)!.id);
  const count = nights.length === 1 ? 7 : 1 + (Date.parse(last) - Date.parse(first)) / 86_400_000;
  const start = addDays(first, -count);
  const previous = all.filter(n => n.scope !== 'nap' && dateOf(n.id) >= start && dateOf(n.id) < first);
  const current = averages(nights),
    baseline = averages(previous);
  const kinds = (kind: NightRow['kind']) => nights.filter(n => n.kind === kind).map(n => n.id);
  const facts: ReportFacts = {
    language,
    nights,
    range: { first, last, nights: nights.length },
    averages: current,
    comparisons: [],
    coverage: {
      sources: [...new Set(nights.flatMap(n => (n.source ? [n.source] : [])))],
      stageNights: kinds('stages'),
      inBedOnly: kinds('inBedOnly'),
      saidOnly: kinds('saidOnly'),
      none: kinds('none'),
    },
  };
  if (baseline.nightsWithStages && current.nightsWithTimes) {
    facts.previous = { first: start, last: addDays(first, -1), count, averages: baseline };
    facts.delta = {};
    const keys: DeltaKey[] =
      nights.length === 1 ? ['asleep', 'deep', 'awake', 'bed'] : ['asleep', 'deep', 'awake', 'onset', 'bed', 'wake'];
    for (const k of keys) {
      const field = k === 'bed' ? 'bedMin18' : k === 'wake' ? 'wakeMin18' : k;
      const a = current[field],
        b = baseline[field];
      if (numeric(a) && numeric(b)) facts.delta[k] = a - b;
    }
  }
  compare(facts, previous);
  return facts;
}

/** Never send multi-night traces, file paths, IDs from the local database or old answers to a writer. */
export function writerFacts(facts: ReportFacts) {
  return {
    ...facts,
    nights: facts.nights.map(({ stages, heartRate, range, said, ...n }) => ({
      ...n,
      said: said.map(({ topic, text }) => ({ topic, text })),
      ...(facts.nights.length === 1
        ? {
            stages: stages?.map(s => ({ stage: s.stage, start: clockOf(s.start), end: clockOf(s.end) })),
            heartRate: heartRate?.map(p => ({ ...p, time: clockOf(p.time) })),
          }
        : {}),
    })),
  };
}
export function reportInputHash(nights: NightRow[]): string {
  // Hash semantic data only, independent of language, property order, file and row IDs.
  const canonical = (_key: string, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))
      : v;
  return createHash('sha256')
    .update(
      JSON.stringify(
        nights
          .map(({ label, said, ...night }) => ({
            ...night,
            said: said
              .map(({ topic, text }) => ({
                topic,
                text: topic === 'recovery' && night.feeling ? night.feeling : text,
              }))
              .sort((a, b) => a.topic.localeCompare(b.topic)),
          }))
          .sort((a, b) => a.id.localeCompare(b.id)),
        canonical
      )
    )
    .digest('hex');
}
export function changedNights(facts: ReportFacts, current: NightRow[]) {
  const map = new Map(current.map(n => [n.id, n]));
  return facts.nights.filter(n => !map.has(n.id) || reportInputHash([n]) !== reportInputHash([map.get(n.id)!]))
    .length;
}

function numericEvidence(facts: ReportFacts, includeStages = false) {
  const clocks = new Set<string>(),
    minutes = new Set<number>(),
    counts = new Set([facts.range.nights]);
  const numbers = new Set<number>(),
    days = new Set<number>(),
    dates = new Set<string>();
  const putDay = (id: string) => {
    const parts = dateParts(id, 'en');
    days.add(parts.day);
    dates.add(parts.date.toLowerCase());
  };
  const add = (values: unknown[]) => values.filter(numeric).forEach(v => numbers.add(Math.abs(v)));
  for (const n of facts.nights) {
    putDay(n.id);
    if (n.bed) clocks.add(n.bed);
    if (n.wake) clocks.add(n.wake);
    add(Object.values(n));
    for (const k of [
      'asleep',
      'inBed',
      'deep',
      'core',
      'rem',
      'awake',
      'waso',
      'onset',
      'longestAwake',
      'finalAwake',
    ] as const)
      if (numeric(n[k])) minutes.add(n[k]!);
    if (includeStages)
      for (const stage of n.stages ?? []) {
        clocks.add(clockOf(stage.start));
        clocks.add(clockOf(stage.end));
        minutes.add(Math.round(duration(stage)));
      }
    if (facts.nights.length === 1)
      n.heartRate?.forEach(p => {
        clocks.add(clockOf(p.time));
        numbers.add(p.bpm);
      });
  }
  for (const a of [facts.averages, facts.previous?.averages])
    if (a) {
      for (const v of [a.bedMin18, a.wakeMin18]) if (numeric(v)) clocks.add(formatClock(v));
      for (const v of [a.asleep, a.awake, a.deep, a.waso, a.onset]) if (numeric(v)) minutes.add(v);
      counts.add(a.nightsWithStages);
      counts.add(a.nightsWithTimes);
      add(Object.values(a));
    }
  if (facts.previous) {
    counts.add(facts.previous.count);
    for (let i = 0; i < facts.previous.count; i++) putDay(addDays(facts.previous.first, i));
  }
  for (const c of facts.comparisons) {
    if (c.clock) clocks.add(c.clock);
    for (const g of c.groups) {
      minutes.add(g.value);
      counts.add(g.nights.length);
    }
  }
  for (const value of Object.values(facts.delta ?? {})) minutes.add(Math.abs(value));
  add([...minutes, ...counts, ...days]);
  return (text: string) => {
    let valid = true;
    function check(pattern: RegExp, match: (...parts: string[]) => boolean) {
      text = text.replace(pattern, (...args: string[]) => {
        if (!match(...args)) valid = false;
        return ' ';
      });
    }
    check(/(\d{1,2}):(\d\d)/g, (_, h, m) => clocks.has(h.padStart(2, '0') + ':' + m));
    check(
      /(\d+)\s*(?:小时|h(?:ours?)?)\s*(?:(\d+)\s*(?:分钟?|min(?:utes?)?))?/gi,
      (_, h, m) => Number(m ?? 0) < 60 && minutes.has(Number(h) * 60 + Number(m ?? 0))
    );
    check(/(\d+)\s*(?:分钟?|min(?:utes?)?)/gi, (_, m) => minutes.has(+m));
    check(/(\d{1,2})日/g, (_, day) => days.has(+day));
    check(/\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2}\b/gi, date =>
      dates.has(date.toLowerCase().replace(/\s+/, ' '))
    );
    check(/(\d+)\s*(?:晚|nights?)/gi, (_, n) => counts.has(+n));
    check(/\d+(?:\.\d+)?/g, n => numbers.has(+n));
    return valid;
  };
}
const object = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const only = (o: Record<string, unknown>, keys: string[]) => Object.keys(o).every(k => keys.includes(k));
const banned =
  /[·•]|评分|分数|打分|等级|评级|失眠症|睡眠呼吸暂停|呼吸暂停综合征|诊断|仅供参考|医疗建议|免责声明|\b(?:scor(?:e|ing)|grade|rating|insomnia|apn[oe]ea|apnea|diagnos\w*|disclaimer|medical advice|for reference only)\b/i;
/** Keep the local fallback when a night headline or interpretation invents a measurement. */
export function groundedNight(
  row: NightRow,
  language: Language,
  summary: string,
  interpretation: string,
  action: string
) {
  if ([summary, interpretation, action].some(text => banned.test(text))) return false;
  const grounded = numericEvidence(reportFacts([row], [row.id], language), true);
  const fromUser = (line: string) =>
    row.said.reduce(
      (text, answer) => text.replaceAll('「' + answer.text + '」', '').replaceAll('"' + answer.text + '"', ''),
      line
    );
  return grounded(fromUser(summary)) && grounded(fromUser(interpretation));
}
export function validateWriting(value: unknown, facts: ReportFacts): string[] {
  const errors: string[] = [];
  if (
    !object(value) ||
    !only(value, ['headline', 'subline', 'findings', 'next']) ||
    !Array.isArray(value.findings) ||
    value.findings.length < 1 ||
    value.findings.length > 3 ||
    !Array.isArray(value.next) ||
    value.next.length > (facts.nights.length === 1 ? 1 : 3)
  )
    return ['shape'];
  const grounded = numericEvidence(facts);
  function field(v: unknown, length: number, key: string) {
    if (typeof v !== 'string' || !v.trim() || v.length > length || /[\r\n]/.test(v)) errors.push(key + ':length');
    else if (banned.test(v)) errors.push(key + ':language');
    else if (!grounded(v)) errors.push(key + ':number');
  }
  field(value.headline, 32, 'headline');
  field(value.subline, 40, 'subline');
  if (typeof value.subline === 'string' && !/\d/.test(value.subline)) errors.push('subline:number');
  for (const [i, f] of value.findings.entries()) {
    if (!object(f) || !only(f, ['title', 'text', 'comparison', 'focus'])) {
      errors.push('finding:shape');
      continue;
    }
    field(f.title, 24, 'title' + i);
    field(f.text, 80, 'finding' + i);
    if (f.comparison !== undefined && !facts.comparisons.some(c => c.id === f.comparison)) errors.push('comparison');
    const focus = f.focus;
    if (
      focus !== undefined &&
      (!object(focus) ||
        !only(focus, ['start', 'end']) ||
        facts.nights.length !== 1 ||
        !facts.nights[0].stages?.some(
          s => s.stage === 'awake' && clockOf(s.start) === focus.start && clockOf(s.end) === focus.end
        ))
    )
      errors.push('focus');
  }
  for (const item of value.next) {
    if (!object(item) || !only(item, ['title', 'reason', 'tryTonight']) || typeof item.tryTonight !== 'boolean') {
      errors.push('next:shape');
      continue;
    }
    field(item.title, 24, 'next');
    if (item.reason !== undefined) field(item.reason, 30, 'reason');
  }
  return errors;
}
export const writingSchema = `{ "headline": "string <=32", "subline": "string <=40, include a measured number",
"findings": [{ "title": "string <=24", "text": "string <=80", "comparison"?: "existing comparison id",
"focus"?: { "start": "HH:mm", "end": "HH:mm" } }], "next": [{ "title": "string <=24", "reason"?: "string <=30", "tryTonight": true }] }`;
