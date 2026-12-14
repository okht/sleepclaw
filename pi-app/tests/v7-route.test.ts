import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  afterCommand,
  initialRoute,
  recordRoute,
  selectPeriod,
  showCalendar,
  stepRoute,
  versions,
  type Route,
} from '../src/renderer/route.js';
import { pastNights } from '../src/domain/night.js';
import type { AppSnapshot } from '../src/shared/types.js';
import { completed, fixed, investigation, nightReport, row, saved, snapshot, watch } from './v7-render.js';
import { fixtureRows } from './v7-fixture.js';

const current = completed();
const collection = completed({
  active: { ...investigation, step: 'questions' },
  question: { id: 'q', text: '?', scope: 'sleep', topic: 'noise' },
  reports: [],
});
test('empty, recovery, completed, incomplete and next-day launch decisions', () => {
  assert.equal(initialRoute(snapshot(), fixed).page, 'today');
  assert.equal(showCalendar(snapshot()), false);
  assert.equal(showCalendar(completed()), true);
  assert.equal(showCalendar(snapshot({ sleepReports: [saved()] })), true);
  assert.equal(initialRoute({ ...current, recovery: {} }, fixed).page, 'broken');
  assert.equal(initialRoute(current, fixed).page, 'night');
  assert.equal(initialRoute(collection, fixed).page, 'question');
  assert.equal(stepRoute({ ...collection, active: { ...investigation, step: 'record' } }, fixed).page, 'confirm');
  const accepted = completed({ feedback: [{ reportId: 'result', choice: 'accepted', createdAt: fixed }] });
  assert.deepEqual(initialRoute(accepted, '2026-12-14T08:00:00+08:00'), { page: 'checkin', reportId: 'result' });
  assert.equal(initialRoute(accepted, '2026-12-15T08:00:00+08:00').page, 'today');
});

test('watch takes precedence, past merges by night, fresh import ignores historical selection', () => {
  const phone = { ...watch, id: 'phone', source: 'iPhone', asleepMinutes: 540 };
  const data = completed({ candidates: [phone, watch] });
  assert.equal(recordRoute(data, fixed).candidate?.id, 'watch');
  assert.equal(recordRoute(data, '2026-12-22T08:00:00+08:00', true).page, 'add');
  const past = pastNights(data.investigations, data.candidates, data.reports);
  assert.equal(past.length, 1);
  assert.equal(past[0].reportId, nightReport.id);
  assert.equal(past[0].candidateId, 'watch');
  assert.equal(pastNights([], data.candidates, [])[0].reportId, undefined);
  assert.equal(
    versions(completed({ reports: [{ ...nightReport, id: 'other', investigationId: 'x' }, nightReport] })).length,
    1
  );
});
const report = completed({ openReportId: 'saved', sleepReports: [saved()] });
const cases: [string, AppSnapshot, Route, Route['page']][] = [
  ['resetData', snapshot(), { page: 'broken' }, 'today'],
  ['restoreBackup', current, { page: 'broken' }, 'night'],
  ['checkin', snapshot(), { page: 'checkin' }, 'today'],
  ['startNight', snapshot(), { page: 'today' }, 'add'],
  ['startNight', current, { page: 'today' }, 'confirm'],
  ['import', snapshot(), { page: 'importing' }, 'add'],
  ['import', current, { page: 'importing' }, 'confirm'],
  ['import', current, { page: 'importing', returnTo: { page: 'settings' } }, 'settings'],
  ['chooseNight', collection, { page: 'confirm' }, 'question'],
  ['chooseNight', collection, { page: 'pick' }, 'question'],
  ['chooseNight', collection, { page: 'range' }, 'question'],
  ['chooseNight', collection, { page: 'add' }, 'question'],
  ['retryQuestion', collection, { page: 'question' }, 'question'],
  ['answerNight', collection, { page: 'question' }, 'question'],
  ['answerNight', current, { page: 'question' }, 'night'],
  ['nightResult', current, { page: 'question' }, 'night'],
  ['nightResult', current, { page: 'working' }, 'night'],
  ['nightResult', current, { page: 'settings' }, 'night'],
  ['select', current, { page: 'past' }, 'night'],
  ['select', collection, { page: 'past' }, 'question'],
  ['deleteNight', snapshot(), { page: 'night' }, 'today'],
  ['editAnswer', current, { page: 'night' }, 'night'],
  ['reportOpen', report, { page: 'past' }, 'report'],
  ['reportCreate', report, { page: 'select' }, 'report'],
  ['reportCreate', report, { page: 'writing' }, 'report'],
  ['reportRetry', report, { page: 'settings' }, 'report'],
  ['reportRewrite', report, { page: 'report' }, 'report'],
  ['reportDelete', snapshot(), { page: 'report' }, 'past'],
  ['reportAsk', report, { page: 'report' }, 'report'],
  ['reportAction', report, { page: 'report' }, 'report'],
  ['askNight', current, { page: 'night' }, 'night'],
  ['retrySend', current, { page: 'night' }, 'night'],
  ['loginSubscription', current, { page: 'settings' }, 'settings'],
  ['configure', current, { page: 'settings' }, 'settings'],
  ['setProfile', current, { page: 'settings' }, 'settings'],
  ['logoutSubscription', current, { page: 'settings' }, 'settings'],
];
for (const [command, data, from, to] of cases)
  test(from.page + ' / ' + command + ' → ' + to, () => {
    const next = afterCommand(command, data, from, fixed);
    assert.equal(next.page, to);
    if (to === 'report' && next !== from) assert.equal(next.reportId, 'saved');
  });
test('period presets select nights in order and never substitute naps for nights', () => {
  const items = fixtureRows.map(row => ({ id: row.id, row, scope: 'main' as const })).reverse();
  assert.equal(selectPeriod(items, 'last7').length, 7);
  assert.equal(selectPeriod(items, 'last30').length, 14);
  assert.equal(selectPeriod(items, 'thisMonth', new Date(2026, 11, 16)).length, 13);
  assert.equal(selectPeriod([{ id: row.id + '@12:00', row, scope: 'nap' }, ...items], 'last7')[0], items[0].id);
});
