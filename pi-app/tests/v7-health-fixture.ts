import { addDays, dateOf } from '../src/domain/night.js';
import { fixtureRows } from './v7-fixture.js';

/** Rebase the supplied synthetic week onto a local morning for repeatable UI checks. */
export function syntheticHealth(lastNight: string, complete = false) {
  const offset = Math.round((Date.parse(lastNight) - Date.parse(complete ? '2026-12-13' : '2026-12-12')) / 86400000);
  const day = (value: string) => addDays(dateOf(value), offset) + value.slice(10);
  const records: string[] = [];
  const stages = {
    awake: 'Awake',
    core: 'AsleepCore',
    rem: 'AsleepREM',
    deep: 'AsleepDeep',
    unspecified: 'AsleepUnspecified',
  };
  function put(type: string, value: string | number, source: string, start: string, end: string, unit = '') {
    records.push(
      `<Record type="${type}" sourceName="${source}" startDate="${day(start)}" endDate="${day(end)}" value="${value}" unit="${unit}"/>`
    );
  }
  const sleep = (kind: string, source: string, start: string, end: string) =>
    put('HKCategoryTypeIdentifierSleepAnalysis', 'HKCategoryValueSleepAnalysis' + kind, source, start, end);
  for (const n of fixtureRows.filter(n => complete || n.id <= '2026-12-12')) {
    if (!n.range || !n.source) continue;
    const { start, end } = n.range;
    sleep('InBed', n.source, start, end);
    for (const s of n.stages ?? []) sleep(stages[s.stage], n.source, s.start, s.end);
    if (!complete && n.id === '2026-12-12') sleep('InBed', 'iPhone', start, end);
    for (const point of n.heartRate ?? [])
      put('HKQuantityTypeIdentifierHeartRate', point.bpm, n.source, point.time, point.time, 'count/min');
    if (n.hrvMs) put('HKQuantityTypeIdentifierHeartRateVariabilitySDNN', n.hrvMs, n.source, start, start, 'ms');
    if (n.respiratoryRate)
      put('HKQuantityTypeIdentifierRespiratoryRate', n.respiratoryRate, n.source, end, end, 'count/min');
    if (n.oxygenSaturation)
      put('HKQuantityTypeIdentifierOxygenSaturation', n.oxygenSaturation / 100, n.source, end, end, '%');
  }
  if (!complete) sleep('AsleepCore', 'Apple Watch', '2026-12-12T13:20:00+08:00', '2026-12-12T13:52:00+08:00');
  return '<HealthData>' + records.join('') + '</HealthData>';
}
