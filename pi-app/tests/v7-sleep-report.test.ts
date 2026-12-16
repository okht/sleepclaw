import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  reportFacts,
  validateWriting,
  renderReportMarkdown,
  writerFacts,
  reportInputHash,
  changedNights,
} from '../src/domain/sleep-report.js';
import { formatClock, nightMetrics } from '../src/domain/night.js';
import type { Averages, NightRow, ReportWriting } from '../src/shared/night.js';
import {
  expected,
  fixtureRows,
  oneFacts,
  weekFacts,
  oneKey,
  weekKey,
  oneWriting,
  weekWriting,
} from './v7-fixture.js';

function numbers(row: NightRow, values: object) {
  for (const [key, n] of Object.entries(values)) assert.equal(row[key as keyof NightRow], n, row.id + ' ' + key);
  if (!Object.keys(values).length) assert.equal(row.asleep, undefined);
}
function fixtureAverages({ bedMin18: bed, wakeMin18: wake, ...values }: Averages) {
  return { ...values, bed, wake, bedClock: formatClock(bed!), wakeClock: formatClock(wake!) };
}
for (const n of fixtureRows)
  test('v7 measured data ' + n.id, () => {
    numbers(n, expected.perNight[n.id as keyof typeof expected.perNight]);
  });
test('v7 averages, median and factor comparisons match the supplied week', () => {
  const e = expected[weekKey],
    f = weekFacts;
  assert.deepEqual(fixtureAverages(f.averages), e.averages);
  assert.deepEqual(fixtureAverages(f.previous!.averages), e.previous);
  assert.deepEqual(f.delta, e.delta);
  const split = f.comparisons.find(c => c.id === 'bedtime_split')!;
  const noise = f.comparisons.find(c => c.id === 'factor_外面吵_waso')!;
  const [early, late] = split.groups.map(g => ({ nights: g.nights.length, asleep: g.value }));
  assert.deepEqual({ medianBedClock: split.clock, early, late }, e.bedtimeSplit);
  const [yes, no] = noise.groups.map(g => ({ nights: g.nights.length, waso: g.value }));
  assert.deepEqual({ with: yes, without: no }, e.factor_外面吵);
  assert.ok(writerFacts(f).nights.every(r => !('stages' in r) && !('heartRate' in r)));
});
test('v7 one night compares the seven preceding calendar days and splits at the longest awakening', () => {
  const e = expected[oneKey],
    f = oneFacts;
  numbers(f.nights[0], e.night);
  assert.deepEqual(fixtureAverages(f.previous!.averages), e.previous);
  assert.deepEqual(f.delta, e.delta);
  assert.deepEqual(
    f.comparisons.find(c => c.id === 'longest_awake_split_deep')!.groups.map(g => g.value),
    [70, 10]
  );
  const { hrvMs, respiratoryRate, oxygenSaturation } = f.nights[0];
  assert.deepEqual([hrvMs, respiratoryRate, oxygenSaturation], [42, 14, 96]);
});
test('v7 overlapping stages count once, gaps are left open, and recollection never becomes a measurement', () => {
  const r = oneFacts.nights[0];
  assert.deepEqual(nightMetrics([...r.stages!, r.stages![1]]), nightMetrics(r.stages!));
  assert.equal(nightMetrics(r.stages!.toSpliced(1, 1)).asleep, 398);
  const f = reportFacts(fixtureRows, ['2026-12-08'], 'zh');
  assert.equal(f.averages.asleep, undefined);
  assert.equal(f.nights[0].recalledSleep, '大概 6 小时');
  assert.equal(f.previous, undefined);
  assert.equal(
    reportFacts(
      fixtureRows.slice(-2),
      fixtureRows.slice(-2).map(r => r.id),
      'en'
    ).comparisons.length,
    0
  );
});
for (const [name, facts, writing] of [
  ['one', oneFacts, oneWriting],
  ['week', weekFacts, weekWriting],
] as const) {
  test('v7 ' + name + ' report writing validates against facts', () => {
    assert.deepEqual(validateWriting(writing, facts), []);
    for (const text of [
      '21:18',
      '19 小时 59 分',
      '99 晚',
      '95日',
      '89 min',
      'Feb 29',
      '7 h 59 min',
      '得分 909',
      '失眠症',
      '仅供参考',
      '睡眠呼吸暂停',
      'score 7',
    ]) {
      assert.ok(validateWriting({ ...writing, headline: text }, facts).length, text);
    }
    for (const patch of [
      { comparison: 'does-not-exist' },
      { focus: { start: '02:20', end: '02:50' } },
      { title: 'a'.repeat(25) },
    ]) {
      assert.ok(validateWriting({ ...writing, findings: [{ ...writing.findings[0], ...patch }] }, facts).length);
    }
    assert.ok(validateWriting({ ...writing, next: [{ title: 'a', tryTonight: 'true' }] }, facts).length);
    assert.ok(validateWriting(null, facts).length);
    assert.ok(validateWriting({ ...writing, findings: [] }, facts).length);
  });
}
test('v7 Markdown exactly matches handoff, including blank measurements and merged trial rows', () => {
  const md = readFileSync(
    new URL('../../docs/redesign-v7/fixtures/report-2026-12-07_2026-12-13.md', import.meta.url),
    'utf8'
  ).replaceAll('\r\n', '\n');
  assert.equal(
    renderReportMarkdown(weekFacts, weekWriting as ReportWriting, {
      model: 'ChatGPT',
      createdAt: '2026-12-14T08:12:00+08:00',
    }),
    md
  );
  assert.doesNotMatch(renderReportMarkdown(weekFacts), /✦/);
  assert.match(renderReportMarkdown(oneFacts), /42 毫秒/);
});
test('v7 semantic hashes ignore display labels and input order, changes and deletions count once', () => {
  assert.equal(
    reportInputHash(fixtureRows),
    reportInputHash(fixtureRows.toReversed().map(n => ({ ...n, label: 'en' })))
  );
  assert.equal(changedNights(weekFacts, fixtureRows), 0);
  const current = structuredClone(fixtureRows.slice(0, -1));
  current.at(-1)!.said.push({ topic: 'reason', text: 'night shift' });
  assert.equal(changedNights(weekFacts, current), 2);
});
