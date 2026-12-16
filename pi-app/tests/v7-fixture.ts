import data from '../../docs/redesign-v7/fixtures/nights-synthetic.json' with { type: 'json' };
import examples from '../../docs/redesign-v7/fixtures/report-writing-example.json' with { type: 'json' };
import { fromRecords, parseFeeling } from '../src/domain/night.js';
import { reportFacts } from '../src/domain/sleep-report.js';
import type { HealthRecord } from '../src/shared/types.js';
import type { NightRow } from '../src/shared/night.js';

export const weekKey = 'report_2026-12-07_2026-12-13',
  oneKey = 'report_2026-12-12';
export const weekWriting = examples[weekKey],
  oneWriting = examples[oneKey];
export const { expected } = data;
export const fixtureRows = data.nights.map((n): NightRow => {
  const { id, label, inBed, source } = n;
  const row: NightRow = { id, label, said: [], kind: 'none' };
  if (inBed && source) {
    const records: HealthRecord[] = [];
    function addRecord(type: HealthRecord['type'], value: string | number, start: string, end: string, unit = '') {
      records.push({
        id: String(records.length),
        source: source!,
        type,
        value,
        start,
        end,
        unit,
        startOffset: '+08:00',
        endOffset: '+08:00',
      });
    }
    addRecord('sleep', 'inBed', inBed.start, inBed.end);
    for (const s of n.stages ?? []) addRecord('sleep', s.stage, s.start, s.end);
    for (const p of n.heartRate ?? []) addRecord('heartRate', p.bpm, p.time, p.time, 'bpm');
    if (n.vitals) {
      addRecord('hrv', n.vitals.hrvMs, inBed.start, inBed.start, 'ms');
      addRecord('respiratoryRate', n.vitals.respiratoryRate, inBed.end, inBed.end, 'count/min');
      addRecord('oxygenSaturation', n.vitals.oxygenSaturation / 100, inBed.end, inBed.end, '%');
    }
    Object.assign(row, fromRecords(id, source, inBed, records, 'zh'));
  } else if (n.kind === 'said') row.kind = 'saidOnly';
  row.feeling = parseFeeling(n.feeling);
  row.said = Object.entries(n.said).map(([topic, value]) => ({
    topic,
    text: Array.isArray(value) ? value.join('、') : String(value),
  }));
  row.recalledSleep = n.said.recalledSleep;
  if (n.tried) row.tried = { action: n.tried, checkin: n.checkin === '有用' ? 'helped' : 'unhelpful' };
  return row;
});
export const weekFacts = reportFacts(fixtureRows, { first: '2026-12-07', last: '2026-12-13' }, 'zh');
export const oneFacts = reportFacts(fixtureRows, ['2026-12-12'], 'zh');
