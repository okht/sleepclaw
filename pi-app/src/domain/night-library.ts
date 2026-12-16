import type { DomainSnapshot, Fact, HealthRecord, Investigation, Language, SleepCandidate } from '../shared/types.js';
import type { Interval, NightRow } from '../shared/night.js';
import { identifyCandidates } from '../health/analysis.js';
import {
  addDays,
  candidateScope,
  dateOf,
  fromRecords,
  investigationNight,
  nightDate,
  nightLabel,
  pastNights,
  withAnswers,
} from './night.js';

/** A chronological index for one device. The prefix maximum includes intervals
 * that start earlier but still span the requested range, e.g. a whole in-bed night. */
function indexIntervals<T extends Interval>(items: T[]) {
  let furthest = -Infinity;
  const ordered = items
    .map(item => ({ item, start: Date.parse(item.start), end: Date.parse(item.end) }))
    .sort((a, b) => a.start - b.start)
    .map(entry => ({ ...entry, through: (furthest = Math.max(furthest, entry.end)) }));
  return (start: number, end: number) => {
    let low = 0,
      high = ordered.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (ordered[mid].through <= start) low = mid + 1;
      else high = mid;
    }
    const result: T[] = [];
    for (let i = low; i < ordered.length && ordered[i].start < end; i++) {
      if (ordered[i].end > start) result.push(ordered[i].item);
    }
    return result;
  };
}

/** Keep the source time zone from HealthKit even when the PC is in another time zone.
 * Candidate detection is shared with the CLI. Also preserve standalone in-bed recordings. */
export function libraryCandidates(records: HealthRecord[], language: Language): SleepCandidate[] {
  const grouped = new Map<string, HealthRecord[]>();
  for (const record of records) {
    if (record.type !== 'sleep') continue;
    const group = grouped.get(record.source) ?? [];
    group.push(record);
    grouped.set(record.source, group);
  }
  const candidates: SleepCandidate[] = [];
  for (const group of grouped.values()) {
    const found = identifyCandidates(group);
    const matching = indexIntervals(found);
    const samples = indexIntervals(group);
    for (const r of group)
      if (r.value === 'inBed' && !matching(Date.parse(r.start), Date.parse(r.end)).length) {
        found.push({ start: r.start, end: r.end, id: r.id, source: r.source, asleepMinutes: 0 });
      }
    for (const c of found) {
      const start = Date.parse(c.start),
        end = Date.parse(c.end);
      const spans = samples(start, end);
      const range = {
        start: spans.find(r => Date.parse(r.start) === start)?.start ?? c.start,
        end: spans.find(r => Date.parse(r.end) === end)?.end ?? c.end,
      };
      const scope = candidateScope(range);
      const id = nightDate(range, scope) + (scope === 'nap' ? '@' + range.start.slice(11, 16) : '');
      candidates.push({ ...c, ...range, row: fromRecords(id, c.source, range, spans, language, scope) });
    }
  }
  return candidates.sort((a, b) => Date.parse(b.start) - Date.parse(a.start) || a.source.localeCompare(b.source));
}
export function rowForNight(
  i: Investigation,
  facts: Fact[],
  candidates: SleepCandidate[],
  health: (range: Interval, source: string) => HealthRecord[],
  previous: Fact[] = []
): NightRow {
  const id = investigationNight(i),
    scope = i.scope;
  let row: NightRow = {
    id,
    scope,
    kind: 'none',
    said: [],
    label: nightLabel(id, i.language, scope === 'nap' ? 'nap' : 'night'),
  };
  if (i.start && i.end && i.source && i.source !== 'manual') {
    const c = candidates.find(
      c =>
        c.source === i.source &&
        Date.parse(c.start) === Date.parse(i.start!) &&
        Date.parse(c.end) === Date.parse(i.end!)
    );
    const range = c?.row?.range ?? { start: i.start, end: i.end };
    row = fromRecords(id, i.source, range, health(range, i.source), i.language, scope);
  }
  return withAnswers(row, facts, i.language, previous);
}

export function libraryRows(
  state: DomainSnapshot,
  language: Language,
  factsFor: (id: string) => Fact[],
  health: (range: Interval, source: string) => HealthRecord[],
  includeVitals: ReadonlySet<string>
) {
  const rows = pastNights(state.investigations, state.candidates, state.reports, language);
  for (const item of rows) {
    const i = state.investigations.find(i => i.id === item.investigationId);
    const c = state.candidates.find(c => c.id === item.candidateId);
    if (i) {
      const facts = factsFor(i.id);
      const versions = state.reports.filter(r => r.investigationId === i.id);
      const previous = versions[0]?.status === 'stale' ? versions[0].reportedFacts : versions[1]?.reportedFacts;
      // A later import can fill a night that previously had no record.
      if (!i.start && c?.row && i.omittedCandidate !== c.id)
        item.row = withAnswers(c.row, facts, i.language, previous);
      else item.row = rowForNight(i, facts, state.candidates, health, previous);
    }
    if (item.row.range && item.row.source && !i?.start && (i || includeVitals.has(item.id))) {
      const { range, source } = item.row;
      item.row = {
        ...item.row,
        ...Object.fromEntries(
          Object.entries(fromRecords(item.id, source, range, health(range, source), language, item.scope)).filter(
            ([key]) =>
              ['heartRate', 'heartRateAvg', 'heartRateMin', 'hrvMs', 'respiratoryRate', 'oxygenSaturation'].includes(
                key
              )
          )
        ),
      };
    }
    if (item.scope === 'main') {
      const previousDate = addDays(dateOf(item.id), -1);
      const planned = state.plannedActions?.find(p => p.night === previousDate);
      const previous = state.investigations.find(
        inv => inv.scope === 'main' && investigationNight(inv) === previousDate
      );
      if (planned?.checkin === 'helped' || planned?.checkin === 'unhelpful') {
        item.row = { ...item.row, tried: { action: planned.action, checkin: planned.checkin } };
      } else if (previous && !planned) {
        const action = state.reports.find(
          r =>
            r.investigationId === previous.id &&
            state.feedback.some(f => f.reportId === r.id && (f.choice === 'helped' || f.choice === 'unhelpful'))
        );
        const checkin = action && state.feedback.filter(f => f.reportId === action.id).at(-1)?.choice;
        if (action && (checkin === 'helped' || checkin === 'unhelpful'))
          item.row = { ...item.row, tried: { action: action.action, checkin } };
      }
    }
  }
  return rows;
}
