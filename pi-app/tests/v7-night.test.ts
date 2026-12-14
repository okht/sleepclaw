import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { SleepApp } from '../src/controller.js';
import { SleepStore } from '../src/domain/index.js';
import { checkDatabase, dailyBackup, databaseName, resetData, restoreBackup } from '../src/domain/backup.js';
import {
  addDays,
  currentNight,
  launchDecision,
  formatClock,
  formatDuration,
  nightLabel,
} from '../src/domain/night.js';
import { saveReportFile } from '../src/export.js';
import { writeSleepReport, type SleepCompletion } from '../src/agent.js';
import { weekFacts, weekWriting } from './v7-fixture.js';

function directory(t: TestContext, close?: () => Promise<void> | void) {
  const path = mkdtempSync(join(tmpdir(), 'sleepclaw-v7-'));
  t.after(async () => {
    await close?.();
    rmSync(path, { force: true, recursive: true, maxRetries: 4, retryDelay: 100 });
  });
  return path;
}
function setup(t: TestContext, complete?: SleepCompletion) {
  const home = directory(t, () => app.close());
  const app: SleepApp = new SleepApp(home, undefined, { desktop: true, complete });
  return app;
}
const night = '2026-12-12';
const now = '2026-12-13T08:00:00+08:00';
function xml(home: string, source = 'Apple Watch', type = 'AsleepDeep') {
  const file = join(home, 'synthetic.xml');
  const body =
    source === 'bad'
      ? '<HealthData/>'
      : `<HealthData><Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="${source}" value="HKCategoryValueSleepAnalysis${type}" startDate="2026-12-12 23:00:00 +0800" endDate="2026-12-13 06:00:00 +0800" /></HealthData>`;
  writeFileSync(file, body);
  return file;
}
const begin = (app: SleepApp) => app.request('startNight', { night, feeling: 'a_bit_tired' });
test('v7 clock formatting, midnight, early wake, labels and durations', () => {
  for (const [time, id] of [
    ['23:30', '2026-12-12'],
    ['00:30', '2026-12-11'],
    ['07:00', '2026-12-12'],
    ['14:00', '2026-12-12'],
  ])
    assert.equal(currentNight('2026-12-13T' + time + ':00+08:00', []), id);
  assert.equal(
    currentNight('2026-12-13T00:30:00+08:00', [
      {
        id: 'a',
        start: '2026-12-12T18:00:00+08:00',
        end: '2026-12-13T00:20:00+08:00',
        source: 'Watch',
        asleepMinutes: 360,
      },
    ]),
    night
  );
  assert.equal(formatClock(403), '00:43');
  assert.equal(formatDuration(412), '6 小时 52 分');
  assert.equal(formatDuration(420, 'en'), '7 h');
  assert.equal(nightLabel(night), '12月12日 周六晚');
  assert.equal(nightLabel(night, 'en'), 'Sat night, Dec 12');
});
test('v7 launch, durable steps, 3 question limit, one profile question, next day once', async t => {
  const home = directory(t, () => app.close());
  let app: SleepApp = new SleepApp(home, undefined, { desktop: true });
  assert.equal(launchDecision(app.snapshot(), now).page, 'first');
  assert.equal(launchDecision({ ...app.snapshot(), recovery: {} }, now).page, 'broken');
  assert.equal(launchDecision(await begin(app), now).page, 'resume');
  assert.equal(app.snapshot().active?.step, 'record');
  let s = await app.request('chooseNight');
  assert.equal(s.question?.topic, 'recent_context');
  s = await app.request('answerNight', { value: '外面吵' });
  assert.equal(s.question?.topic, 'remembered_awakenings');
  await app.close();
  app = new SleepApp(home, undefined, { desktop: true });
  assert.equal(app.snapshot().question!.id, s.question!.id);
  s = await app.request('answerNight', { skip: true });
  assert.equal(s.question?.scope, 'profile');
  s = await app.request('answerNight', { value: '25–34' });
  assert.equal(s.question, undefined);
  assert.throws(
    () => app.store.saveQuestion(s.active!.id, { topic: 'fourth', scope: 'sleep', id: 'a', text: 'why' }),
    /QUESTION_LIMIT/
  );
  assert.equal(launchDecision(s, now).page, 'night');
  assert.equal(s.reports[0].action, '睡前关上临街那扇窗');
  assert.equal(existsSync(join(home, 'reports')), false);
  const reportId = s.reports[0].id;
  s = await app.request('feedback', { reportId, choice: 'accepted' });
  const tomorrow = '2026-12-14T08:00:00+08:00';
  assert.equal(launchDecision(s, tomorrow).page, 'checkin');
  assert.equal(launchDecision(s, '2026-12-15T08:00:00+08:00').page, 'today');
  s = await app.request('checkin', { reportId, choice: 'helped' });
  assert.equal(launchDecision(s, tomorrow).page, 'today');
  await assert.rejects(app.request('checkin', { reportId, choice: 'helped' }));
  s = await app.request('startNight', { night: '2026-12-13', text: '睡得还好' });
  assert.equal(s.past![0].row.tried?.checkin, 'helped');
  await app.request('chooseNight');
  for (let i = 0; i < 3; i++) s = await app.request('answerNight', { skip: true });
  assert.equal(s.reports[0].nightRow?.kind, 'saidOnly');
  assert.equal(s.active?.answered?.length, 3);
});
test('v7 desktop import abort and invalid files roll back, in-bed rows survive and watch is preferred', async t => {
  const app = setup(t);
  for (const file of [xml(app.home, 'bad'), join(app.home, 'missing.zip'), join(app.home, 'bad.dat')])
    await assert.rejects(app.request('import', { path: file }), /IMPORT_NO_SLEEP/);
  const cancel = new AbortController();
  await assert.rejects(
    app.store.importFile(xml(app.home), { signal: cancel.signal, onProgress: () => cancel.abort() }),
    /IMPORT_CANCELLED/
  );
  assert.equal(app.store.getRecords().length, 0);
  assert.equal(app.snapshot().imports.length, 0);
  let s = await app.request('import', { path: xml(app.home, 'iPhone', 'InBed') });
  assert.equal(s.past![0].row.kind, 'inBedOnly');
  assert.equal(s.past![0].row.asleep, undefined);
  s = await app.request('import', { path: xml(app.home) });
  assert.equal(s.past!.length, 1);
  assert.equal(s.past![0].row.source, 'Apple Watch');
  assert.equal(s.past![0].row.bed, '23:00');
  const c = s.past![0].candidateId;
  await begin(app);
  await app.request('chooseNight', { candidateId: c });
  s = await app.request('nightResult');
  assert.equal(s.reports[0].nightRow?.asleep, 420);
  s = await app.request('reportCreate', { nightIds: [night] });
  assert.equal(s.sleepReports![0].status, 'local');
  const id = s.openReportId;
  s = await app.request('import', { path: xml(app.home) });
  assert.equal(s.sleepReports![0].changed, 0);
  assert.equal(s.reports[0].status, 'complete');
  assert.equal(s.past!.length, 1);
  s = await app.request('editAnswer', { topic: 'recovery', value: 'okay' });
  assert.equal(s.sleepReports![0].changed, 1);
  assert.equal(s.reports[0].status, 'stale');
  s = await app.request('reportRewrite', { id });
  assert.equal(s.sleepReports!.length, 2);
  assert.equal(s.sleepReports![1].facts.nights[0].feeling, 'a_bit_tired');
  assert.equal(s.sleepReports![0].facts.nights[0].feeling, 'okay');
});
test('v7 delete and undo hide immediately and commit on close', async t => {
  const home = directory(t, () => reopened.close()),
    app = new SleepApp(home, undefined, { desktop: true });
  await begin(app);
  await app.request('chooseNight');
  await app.request('nightResult');
  let s = await app.request('reportCreate', { nightIds: [night] });
  const id = s.active!.id;
  s = await app.request('reportDelete', { id: s.openReportId });
  assert.equal(s.sleepReports?.length, 0);
  s = await app.request('undoDelete');
  assert.equal(s.sleepReports?.length, 1);
  s = await app.request('deleteNight', { id });
  assert.equal(s.past?.length, 0);
  assert.equal(s.active, undefined);
  s = await app.request('undoDelete');
  assert.equal(s.active?.id, id);
  await app.request('deleteNight', { id });
  await app.close();
  const reopened: SleepStore = new SleepStore(home, true);
  assert.equal(reopened.desktopSnapshot(undefined, 'zh').investigations.length, 0);
  assert.equal(reopened.desktopSnapshot(undefined, 'zh').sleepReports![0].changed, 1);
});
test('v7 signed out: custom clocks remain statements, unknown answers still produce results', async t => {
  const app = setup(t);
  await begin(app);
  let state = await app.request('chooseNight', { range: { start: night + 'T23:00:00+08:00', end: now } });
  assert.equal(state.past![0].row.inBed, undefined);
  assert.equal(state.past![0].row.said.at(-1)?.text, '23:00 – 08:00');
  for (let i = 0; i < 3; i++) state = await app.request('answerNight', { skip: true });
  assert.ok(state.reports[0].summary);
  const next = await app.request('anotherAction', { reportId: state.reports[0].id });
  assert.notEqual(next.reports[0].action, state.reports[0].action);
});
test('v7 failed AI falls back, retries use the existing snapshot and unsent prompts are preserved', async t => {
  let fail = true;
  const app = setup(t, async instructions => {
    if (fail) throw new Error('TIMEOUT');
    if (instructions.startsWith('Ask'))
      return JSON.stringify({ topic: 'woke', text: '听到什么？', scope: 'sleep', options: ['车声', '没听到'] });
    if (instructions.startsWith('Write a short'))
      return JSON.stringify({ summary: '醒来有点累。', interpretation: '你提到有点累。', action: '睡前关窗' });
    if (instructions.startsWith('Write only')) return JSON.stringify({ ...weekWriting, headline: 'Bad: 7895 hours' });
    return '这是答复';
  });
  await begin(app);
  let s = await app.request('chooseNight');
  assert.equal(s.active?.aiFailure, 'AI_FAILED');
  fail = false;
  s = await app.request('retryQuestion');
  assert.equal(s.question?.ai, true);
  fail = true;
  s = await app.request('nightResult');
  assert.equal(s.reports[0].aiInterpretation, undefined);
  assert.ok(s.reports[0].summary);
  s = await app.request('askNight', { text: '昨天呢' });
  assert.equal(s.messages[0].failed, true);
  fail = false;
  s = await app.request('retrySend', { messageId: s.messages[0].id });
  assert.deepEqual(
    s.messages.map(m => m.text),
    ['昨天呢', '这是答复']
  );
  s = await app.request('nightResult');
  assert.ok(s.reports[0].aiInterpretation);
  s = await app.request('reportCreate', { nightIds: [night] });
  assert.equal(s.sleepReports![0].status, 'failed');
  const snapshot = s.sleepReports![0].facts;
  s = await app.request('reportRetry', { id: s.openReportId });
  assert.deepEqual(s.sleepReports![0].facts, snapshot);
});
test('v7 reporter retries invalid text once, then stops, and cancels without storing a draft', async t => {
  let calls = 0;
  const answer = await writeSleepReport(
    weekFacts,
    async () => (++calls === 1 ? '{}' : JSON.stringify(weekWriting)),
    new AbortController().signal
  );
  assert.deepEqual(answer, weekWriting);
  assert.equal(calls, 2);
  const app = setup(
    t,
    async (_instructions, _input, signal) =>
      new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(Error('CANCELLED'))))
  );
  await begin(app);
  const request = app.request('reportCreate', { nightIds: [night] });
  await app.request('cancel');
  await assert.rejects(request, /CANCELLED/);
  assert.equal(app.snapshot().sleepReports!.length, 0);
});
test('v7 migration, seven daily backups, restore, reset and preservation of damaged files', t => {
  const home = directory(t),
    path = join(home, databaseName);
  const old = new SleepStore(home);
  const id = old.createInvestigation('synthetic', 'en').id;
  old.close();
  const db = new DatabaseSync(path);
  db.exec('DROP TABLE sleep_reports; PRAGMA user_version=2;');
  db.close();
  const migrated = new SleepStore(home, true);
  assert.equal(migrated.getInvestigation(id).goal, 'synthetic');
  migrated.close();
  const handle = new DatabaseSync(path);
  assert.equal(handle.prepare('PRAGMA user_version').get()?.user_version, 3);
  for (let day = 1; day <= 9; day++) dailyBackup(home, handle, new Date(2030, 1, day));
  handle.close();
  assert.equal(readdirSync(join(home, 'backups')).filter(n => n.endsWith('.sqlite')).length, 7);
  writeFileSync(path, 'bad sqlite');
  assert.throws(() => checkDatabase(path));
  assert.equal(readFileSync(path, 'utf8'), 'bad sqlite');
  restoreBackup(home);
  const restored = new SleepStore(home);
  assert.equal(restored.getInvestigation(id).goal, 'synthetic');
  restored.close();
  const archive = join(home, 'recovery', readdirSync(join(home, 'recovery'))[0], databaseName);
  assert.equal(readFileSync(archive, 'utf8'), 'bad sqlite');
  resetData(home);
  assert.equal(existsSync(path), false);
});
for (const code of ['ENOSPC', 'EACCES', 'EBUSY'])
  test('v7 export failure: ' + code, async t => {
    const app = setup(t);
    const report = app.store.sleepReports.save(weekFacts);
    const status = await saveReportFile(
      report,
      join(app.home, 'preview.pdf'),
      async () => Buffer.from('test'),
      async () => {
        throw Error(code);
      }
    );
    assert.equal(status.status, 'failed');
    assert.ok(app.store.sleepReports.get(report.id));
  });

test('a custom interval clips the chosen device in its source time zone and ignores the other device', async t => {
  const app = setup(t);
  const range = { start: night + 'T23:45', end: '2026-12-13T05:00' };
  await app.request('import', { path: xml(app.home, 'iPhone', 'InBed') });
  await app.request('import', { path: xml(app.home) });
  await begin(app);
  let state = await app.request('chooseNight', { range, source: 'iPhone' });
  assert.equal(state.past?.[0].row.inBed, 315);
  assert.equal(state.past?.[0].row.kind, 'inBedOnly');
  assert.equal(state.past?.[0].row.asleep, undefined);
  assert.equal(
    state.facts.some(f => f.topic === 'recalled_range'),
    false
  );
  state = await app.request('chooseNight', { range, source: 'Apple Watch' });
  assert.equal(state.active?.start, '2026-12-12T23:45+08:00');
  assert.equal(state.past?.[0].row.asleep, 315);
  assert.equal(state.past?.[0].row.deep, 315);
  assert.equal(state.past?.[0].row.source, 'Apple Watch');
  state = await app.request('nightResult');
  assert.equal(state.reports[0].nightRow?.bed, '23:45');
  assert.equal(state.reports[0].nightRow?.wake, '05:00');
  await assert.rejects(app.request('chooseNight', { range, source: 'Absent device' }));
  assert.equal(app.snapshot().active?.source, 'Apple Watch');
  state = await app.request('chooseNight', { range });
  assert.equal(state.past?.[0].row.kind, 'saidOnly');
  assert.equal(state.past?.[0].row.asleep, undefined);
  assert.equal(state.facts.find(f => f.topic === 'recalled_range')?.value, '23:45 – 05:00');
});

test('adding from Past preserves today and a language change does not change a saved sleep report', async t => {
  const app = setup(t);
  let state = await app.request('startNight', { feeling: 'very_tired' });
  const id = state.active!.id,
    date = state.active!.night!;
  await app.request('chooseNight');
  await app.request('nightResult');
  await app.request('reportCreate', { nightIds: [date] });
  state = await app.request('language', { language: 'en' });
  assert.equal(state.sleepReports?.[0].changed, 0);
  state = await app.request('startNight', { fresh: true, feeling: 'refreshed' });
  assert.notEqual(state.active?.id, id);
  assert.ok(state.active!.night! < date);
  assert.equal(state.past?.find(n => n.id === date)?.row.feeling, 'very_tired');
  assert.equal(state.sleepReports?.[0].changed, 0);
});

test('the desktop waits for a cancelled import before closing and keeps its previous night', async t => {
  const home = directory(t);
  let closing: Promise<void> | undefined,
    started = false;
  const app = new SleepApp(
    home,
    event => {
      if (event.type === 'progress' && !started) {
        started = true;
        closing = app.close();
      }
    },
    { desktop: true }
  );
  await begin(app);
  const file = xml(home);
  const item = readFileSync(file, 'utf8').replace(/<\/?HealthData>/g, '');
  writeFileSync(
    file,
    '<HealthData>' +
      Array.from({ length: 2200 }, (_, i) => item.replace('Apple Watch', 'Device ' + i)).join('') +
      '</HealthData>'
  );
  await assert.rejects(app.request('import', { path: file }), /IMPORT_CANCELLED|CANCELLED/);
  assert.equal(started, true);
  await closing;
  const reopened = new SleepStore(home, true);
  try {
    assert.equal(reopened.getRecords().length, 0);
    assert.equal(reopened.snapshot().imports.length, 0);
    assert.equal(reopened.snapshot().active?.night, night);
  } finally {
    reopened.close();
  }
});

test('a matching import enriches a previous self-report, unrelated and duplicate exports do not stale it', async t => {
  const app = setup(t);
  await begin(app);
  await app.request('chooseNight');
  await app.request('nightResult');
  await app.request('reportCreate', { nightIds: [night] });
  let s = await app.request('import', { path: xml(app.home) });
  assert.equal(s.reports[0].status, 'stale');
  assert.equal(s.sleepReports![0].changed, 1);
  assert.equal(s.sleepReports![0].facts.nights[0].kind, 'saidOnly');
  assert.equal(s.past![0].row.asleep, 420);
  s = await app.request('nightResult');
  assert.equal(s.reports[0].nightRow?.asleep, 420);
  assert.equal(s.reports[1].nightRow?.kind, 'saidOnly');
  s = await app.request('reportRewrite', { id: s.sleepReports![0].id });
  const original = s.imports[0].id;
  s = await app.request('import', { path: xml(app.home, 'Phone', 'InBed') });
  assert.equal(s.reports[0].status, 'complete');
  assert.equal(s.sleepReports![0].changed, 0);
  s = await app.request('import', { path: xml(app.home) });
  const duplicate = s.imports.find(i => i.duplicateCount)!;
  assert.ok(duplicate);
  s = await app.request('deleteImport', { id: original });
  assert.equal(s.reports[0].status, 'complete');
  assert.equal(s.sleepReports![0].changed, 0);
  s = await app.request('deleteImport', { id: duplicate.id });
  assert.equal(s.reports[0].status, 'stale');
  assert.equal(s.sleepReports![0].changed, 1);
  assert.equal(s.sleepReports![0].facts.nights[0].asleep, 420);
  assert.equal(s.past![0].row.asleep, undefined);
});

test('a calendar entry can produce a complete report before a night is reviewed', async t => {
  const { syntheticHealth } = await import('./v7-health-fixture.js');
  const app = setup(t);
  const path = join(app.home, 'synthetic.xml');
  writeFileSync(path, syntheticHealth(night));
  const data = await app.request('import', { path });
  assert.equal(data.investigations.length, 0);
  const s = await app.request('reportCreate', { nightIds: [night] });
  const r = s.sleepReports![0];
  assert.equal(r.changed, 0);
  assert.equal(r.facts.nights[0].heartRateAvg, 58);
  assert.equal(r.facts.nights[0].hrvMs, 42);
  assert.equal(r.facts.nights[0].respiratoryRate, 14);
  assert.equal(r.facts.nights[0].oxygenSaturation, 96);
  assert.equal(r.facts.nights[0].deep, 80);
  assert.equal(s.past!.filter(n => n.id === night).length, 1);
});

test('taking a suggestion from a report never edits an old night, and checks in only once', async t => {
  const app = setup(t);
  const today = currentNight(new Date(), []);
  const old = addDays(today, -10);
  await app.request('startNight', { night: old, text: '以前的一晚' });
  await app.request('chooseNight');
  const before = await app.request('nightResult');
  const saved = app.store.sleepReports.save(weekFacts, weekWriting, 'fixture');
  const index = weekWriting.next.findIndex(n => n.tryTonight);
  const s = await app.request('reportAction', { id: saved.id, index });
  assert.deepEqual(s.reports, before.reports);
  const plan = s.plannedActions![0];
  assert.equal(plan.action, weekWriting.next[index].title);
  const tomorrow = addDays(today, 2) + 'T10:00:00+08:00';
  assert.equal(launchDecision(s, tomorrow).page, 'checkin');
  const checked = await app.request('checkin', { reportId: plan.id, choice: 'helped' });
  assert.equal(launchDecision(checked, tomorrow).page, 'today');
  await assert.rejects(app.request('checkin', { reportId: plan.id, choice: 'helped' }));
  const next = await app.request('startNight', { night: addDays(today, 1), feeling: 'refreshed' });
  assert.equal(next.past![0].row.tried?.action, plan.action);
});

test('an accepted standalone action follows the user into the next result for today', async t => {
  const app = setup(t);
  const saved = app.store.sleepReports.save(weekFacts, weekWriting, 'fixture');
  const index = weekWriting.next.findIndex(n => n.tryTonight);
  await app.request('reportAction', { id: saved.id, index });
  await app.request('startNight', { feeling: 'a_bit_tired' });
  await app.request('chooseNight');
  const s = await app.request('nightResult');
  assert.equal(s.reports[0].action, weekWriting.next[index].title);
  assert.equal(s.feedback.at(-1)?.choice, 'accepted');
  assert.equal(s.plannedActions?.length, 0);
});

test('a night interpretation with fabricated durations or scores cannot replace the local result', async t => {
  const app = setup(t, async prompt =>
    JSON.stringify(
      prompt.startsWith('Ask')
        ? { topic: 'evening', scope: 'sleep', text: '晚上做了什么？', options: ['读书', '散步'] }
        : { summary: '你睡了 19 小时。', interpretation: '我给你评分 99。', action: '早点休息' }
    )
  );
  await begin(app);
  await app.request('chooseNight');
  const s = await app.request('nightResult');
  assert.equal(s.active?.aiFailure, 'AI_FAILED');
  assert.equal(s.reports[0].aiInterpretation, undefined);
  assert.doesNotMatch(s.reports[0].summary, /19|99/);
  assert.match(s.reports[0].summary, /有点累/);
});
