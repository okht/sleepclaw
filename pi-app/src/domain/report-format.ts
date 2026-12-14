import type { Language } from '../shared/types.js';
import type { Averages, DeltaKey, NightRow, ReportFacts, ReportWriting } from '../shared/night.js';
import { clockOf, dateParts, formatClock, formatDuration, nightLabel } from './night.js';
import strings from '../renderer/strings.json' with { type: 'json' };

export const averageFields: DeltaKey[] = ['asleep', 'deep', 'bed', 'wake', 'awake', 'onset'];
export const singleFields: DeltaKey[] = ['bed', 'asleep', 'deep', 'awake'];
export const timingFields = ['inBed', 'asleep', 'awake', 'onset', 'awakenings', 'longestAwake'] as const;
export const nightsText = (n: number, lang: Language) =>
  (n === 1 ? strings[lang].format.nights_one : strings[lang].format.nights_other).replace('{{count}}', String(n));
export const dayText = (id: string, lang: Language) => dateParts(id, lang).date;
export function rangeText({ first, last }: { first: string; last: string }, lang: Language) {
  return first === last ? dayText(first, lang) : dayText(first, lang) + ' – ' + dayText(last, lang);
}
export function reportName(f: ReportFacts) {
  const { language: l, nights, range } = f;
  if (nights.length === 1) return 'SleepClaw ' + nights[0].label;
  const start = dayText(range.first, l);
  const end =
    range.first.slice(0, 7) === range.last.slice(0, 7) && l === 'zh'
      ? dateParts(range.last, l).shortDay
      : dayText(range.last, l);
  return l === 'zh'
    ? `SleepClaw ${start}至${end} ${range.nights}晚`
    : `SleepClaw ${start} – ${end} ${nightsText(range.nights, l)}`;
}
export function metricText(row: Averages | NightRow, key: DeltaKey, l: Language) {
  const value = row[key === 'bed' ? 'bedMin18' : key === 'wake' ? 'wakeMin18' : key];
  return value === undefined ? '' : key === 'bed' || key === 'wake' ? formatClock(value) : formatDuration(value, l);
}
export const feelingText = (n: NightRow, l: Language) =>
  n.feeling ? strings[l].today[n.feeling] : (n.said.find(s => s.topic === 'recovery')?.text ?? '');
export const saidDetails = (n: NightRow, l: Language) =>
  n.said
    .filter(a => !['recovery', 'feelingBefore'].includes(a.topic))
    .map(a => a.text)
    .join(l === 'zh' ? '、' : ', ');
export function triedRows(facts: ReportFacts) {
  const l = facts.language,
    zh = l === 'zh';
  const results = new Map<string, { action: string; days: string[]; feelings: string[]; checkins: string[] }>();
  for (const n of facts.nights) {
    if (!n.tried || n.tried.checkin === 'later') continue;
    const { action, checkin } = n.tried;
    const row = results.get(action) ?? { action, days: [], feelings: [], checkins: [] };
    row.days.push(dateParts(n.id, l).shortDay);
    row.feelings.push(feelingText(n, l));
    if (checkin) row.checkins.push(checkin === 'helped' ? strings[l].past.helped : zh ? '没什么用' : 'Didn’t help');
    results.set(action, row);
  }
  const sep = zh ? '、' : ', ';
  return [...results.values()].map(r => ({
    action: r.action,
    dates: r.days.join(sep),
    feelings: r.feelings.join(sep),
    outcome: [...new Set(r.checkins)].join(sep),
  }));
}
export function provenance(facts: ReportFacts, meta?: { model?: string; createdAt: string }) {
  const { language: l, previous, nights } = facts;
  const zh = l === 'zh',
    sources = new Map<string, number>(),
    parts: string[] = [];
  for (const row of nights)
    if (row.kind === 'stages' && row.source) sources.set(row.source, (sources.get(row.source) ?? 0) + 1);
  for (const [s, count] of sources) parts.push(s + ' ' + nightsText(count, l));
  for (const kind of ['inBedOnly', 'saidOnly', 'none'] as const)
    for (const n of nights.filter(n => n.kind === kind)) {
      const date = dayText(n.id, l);
      if (kind === 'inBedOnly')
        parts.push(
          zh
            ? date + '只有' + (n.source ? ' ' + n.source + ' 的' : '') + '在床时间'
            : date + ' in bed only' + (n.source ? ' (' + n.source + ')' : '')
        );
      else if (kind === 'saidOnly') parts.push(zh ? date + '只有你说的' : date + ' self-report only');
      else parts.push(zh ? date + '没有记录' : date + ' no record');
    }
  const lines: string[] = [],
    end = zh ? '。' : '.';
  if (parts.length) lines.push(parts.join(zh ? '；' : ', ') + end);
  if (previous)
    lines.push(
      strings[l].report.comparedWith
        .replace('{{count}}', String(previous.count))
        .replace('{{range}}', rangeText(previous, l)) + end
    );
  if (meta) {
    const time = dayText(meta.createdAt, l) + ' ' + clockOf(meta.createdAt);
    lines.push(
      (meta.model ? strings[l].report.writtenBy.replace('{{model}}', meta.model).replace('{{time}}', time) : time) +
        end
    );
  }
  return lines;
}

// Escape untrusted answers, model text and source names before placing them in Markdown.
const safe = (s: string) => s.replace(/[\\`*_[\]<>|]/g, '\\$&').replace(/[\r\n]+/g, ' ');
const table = (header: string[], rows: string[][]) =>
  [header, header.map(() => '---'), ...rows].map(row => '| ' + row.map(safe).join(' | ') + ' |').join('\n');
export function renderReportMarkdown(
  f: ReportFacts,
  writing?: ReportWriting,
  meta?: { createdAt: string; model?: string }
) {
  const { language: l, range, nights, averages: a, previous } = f;
  const zh = l === 'zh',
    s = strings[l],
    t = s.report,
    n = nights[0],
    one = nights.length === 1;
  const name = one
    ? n.label
    : rangeText(range, l) + (zh ? `（${nightsText(range.nights, l)}）` : ` (${nightsText(range.nights, l)})`);
  const sections = ['# ' + t.title + (zh ? '：' : ' – ') + name];
  const section = (title: string, text: string) => {
    if (text) sections.push('## ' + title, text);
  };
  const ordered = (items: { title: string; text?: string; reason?: string }[]) =>
    items
      .map((item, i) => {
        const text = item.text || item.reason;
        return `${i + 1}. **${safe(item.title)}**` + (text ? (zh ? '　' : ' ') + safe(text) : '');
      })
      .join('\n');
  if (writing) {
    sections.push(safe(writing.headline) + '✦', safe(writing.subline));
    section(t.three + ' ✦', ordered(writing.findings));
  }
  const delta = (k: DeltaKey) => {
    const v = f.delta?.[k];
    return v == null ? '' : (v > 0 ? '▲ ' : v < 0 ? '▼ ' : '') + formatDuration(v, l, true);
  };
  if (!one && a.nightsWithTimes) {
    const compare = previous
      ? zh
        ? `（和前 ${previous.count} 晚比）`
        : ` (vs. previous ${previous.count} nights)`
      : '';
    section(
      t.averages + compare,
      table(
        ['', t.thisPeriod.replace('{{count}}', String(nights.length)), ...(previous ? [t.change] : [])],
        averageFields
          .filter(k => metricText(a, k, l))
          .map(k => [s.metric[k], metricText(a, k, l), ...(previous ? [delta(k)] : [])])
      )
    );
  }
  if (one) {
    const timing = timingFields
      .filter(k => n[k] != null)
      .map(k => [s.metric[k], k === 'awakenings' ? n[k] + (zh ? ' 次' : ' times') : formatDuration(n[k]!, l)]);
    if (n.bed && n.wake) timing.unshift([s.metric.bed, n.bed], [s.metric.wake, n.wake]);
    if (timing.length) section(t.timing, table(['', t.thisNight], timing));
    const stages = (['deep', 'core', 'rem'] as const)
      .filter(k => n[k] != null)
      .map(k => [s.stage[k], formatDuration(n[k]!, l), n.asleep ? Math.round((n[k]! * 100) / n.asleep) + '%' : '']);
    if (stages.length) section(t.stages, table(['', t.thisNight, '%'], stages));
    const vital = [
      [s.metric.heartRate, n.heartRateAvg, s.format.unitBpm],
      [zh ? '最低心率' : 'Lowest pulse', n.heartRateMin, s.format.unitBpm],
      [s.metric.hrv, n.hrvMs, s.format.unitMs],
      [s.metric.respiratoryRate, n.respiratoryRate, s.format.unitBreaths],
      [s.metric.oxygenSaturation, n.oxygenSaturation, '%'],
    ]
      .filter(item => item[1] != null)
      .map(([k, v, u]) => [String(k), v + ' ' + u]);
    if (vital.length) section(t.body, table(['', t.thisNight], vital));
    if (previous)
      section(
        t.compare,
        table(
          ['', t.thisNight, t.previous.replace('{{count}}', '7'), t.change],
          singleFields
            .filter(k => metricText(n, k, l))
            .map(k => [s.metric[k], metricText(n, k, l), metricText(previous.averages, k, l), delta(k)])
        )
      );
    const said = n.said.map(
      v => '- ' + safe(v.text) + (v.previous ? ' (' + safe(s.night.was.replace('{{value}}', v.previous)) + ')' : '')
    );
    if (!n.said.some(v => v.topic === 'recovery') && n.feeling) said.unshift('- ' + feelingText(n, l));
    section(t.youSaid, said.join('\n'));
  }
  const tried = triedRows(f);
  if (tried.length)
    section(
      t.tried,
      table(
        [t.colAction, t.colTried, t.colNextDay, t.colCheckin],
        tried.map(r => [r.action, r.dates, r.feelings, r.outcome])
      )
    );
  if (writing) section(t.next + ' ✦', ordered(writing.next));
  if (!one && !a.nightsWithTimes)
    section(
      t.diary,
      table(
        [t.colDate, t.colFeeling, t.colSaid],
        nights.map(r => [nightLabel(r.id, l, 'date'), feelingText(r, l), saidDetails(r, l)])
      )
    );
  else if (!one)
    section(
      t.diary,
      table(
        [t.colDate, s.metric.bed, s.metric.wake, s.metric.asleep, s.metric.awake, t.colFeeling],
        nights.map(r => [
          nightLabel(r.id, l, 'date'),
          r.bed ?? '',
          r.wake ?? '',
          r.asleep != null ? formatDuration(r.asleep, l) : (r.recalledSleep ?? ''),
          r.awake != null ? formatDuration(r.awake, l, true) : '',
          feelingText(r, l),
        ])
      )
    );
  section(
    t.provenance,
    provenance(f, meta)
      .map(line => '- ' + safe(line))
      .join('\n')
  );
  return sections.join('\n\n') + '\n';
}
