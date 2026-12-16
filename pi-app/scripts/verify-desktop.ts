// Exercise the packaged Electron process using its isolated UI-test profile and synthetic data.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { DatabaseSync } from 'node:sqlite';
import { dailyBackup } from '../src/domain/backup.js';
import { SleepStore } from '../src/domain/index.js';
import { reportFacts } from '../src/domain/sleep-report.js';
import { addDays, currentNight } from '../src/domain/night.js';
import { fixtureRows, oneWriting, weekWriting } from '../tests/v7-fixture.js';
import strings from '../src/renderer/strings.json' with { type: 'json' };
import { syntheticHealth } from '../tests/v7-health-fixture.js';
import { fixtureProvider } from '../tests/v7-provider.js';

const binary = resolve(process.env.SLEEPCLAW_SMOKE_EXECUTABLE ?? 'out/SleepClaw-win32-x64/sleepclaw.exe');
assert.ok(existsSync(binary));
const root = resolve('output/verification');
mkdirSync(root, { recursive: true });
const home = mkdtempSync(join(root, 'desktop-'));
const cases = process.argv.slice(2);
const reports = cases.includes('reports'),
  broken = cases.includes('broken');
const ai = cases.includes('ai'),
  day2 = cases.includes('day2'),
  restore = cases.includes('restore');
const save = (file: string, bytes: string) => writeFileSync(join(home, file), bytes);
const settings = { language: 'zh', appearance: 'light' };
save('settings.json', JSON.stringify(settings));
const reportIds: string[] = [];
if (reports) {
  const store = new SleepStore(home, true);
  const anchor = '2026-12-13';
  for (const delta of [-28, -14, 0]) {
    const file = 'synthetic' + delta + '.xml';
    save(file, syntheticHealth(addDays(anchor, delta), true));
    await store.importFile(join(home, file));
  }
  const map = new Map(store.desktopSnapshot(undefined, 'zh').past?.map(n => [n.id, n.candidateId]));
  const ids: string[] = [];
  for (let i = 29; i >= 0; i--) {
    const original = fixtureRows.at(-1 - (i % 14))!;
    const night = addDays(anchor, -i);
    ids.push(night);
    const item = store.startNight({ night, feeling: original.feeling ?? 'okay' });
    store.chooseNight(item.id, 'zh', { candidateId: map.get(night) });
    const topics: Record<string, string> = {
      beforeSleep: 'recent_context',
      recalledSleep: 'sleep_duration_hours',
      wokeAt0200: 'wake_reason',
    };
    for (const { topic, text } of original.said)
      if (topics[topic]) store.setFact(item.id, { topic: topics[topic], value: text, scope: 'sleep' });
    if (original.tried) {
      store.planForTonight(addDays(night, -1), original.tried.action);
      const plan = store.desktopSnapshot(item.id, 'zh').plannedActions!.find(p => p.night === addDays(night, -1))!;
      store.checkPlannedAction(plan.id, 'helped');
    }
    store.buildReport(item.id);
  }
  const rows = store.desktopSnapshot(undefined, 'zh', ids).past!.map(n => n.row);
  reportIds.push(store.sleepReports.save(reportFacts(rows, ids.slice(-7), 'zh'), weekWriting, '交接稿合成示例').id);
  reportIds.push(store.sleepReports.save(reportFacts(rows, ['2026-12-12'], 'zh'), oneWriting, '交接稿合成示例').id);
  reportIds.push(store.sleepReports.save(reportFacts(rows, ids, 'zh')).id);
  assert.ok(store.desktopSnapshot(undefined, 'zh').sleepReports!.every(r => r.changed === 0));
  store.close();
}
if (day2 || restore) {
  const store = new SleepStore(home);
  const previous = addDays(currentNight(new Date(), []), -1);
  save('synthetic.xml', syntheticHealth(previous));
  await store.importFile(join(home, 'synthetic.xml'));
  const candidate = store.desktopSnapshot(undefined, 'zh').past!.find(n => n.id === previous)!.candidateId;
  const i = store.startNight({ night: previous, feeling: 'very_tired' });
  store.chooseNight(i.id, 'zh', { candidateId: candidate });
  store.answer(i.id, '外面吵');
  store.recordFeedback(store.buildReport(i.id).id, 'accepted');
  store.close();
  if (restore) {
    const db = new DatabaseSync(join(home, 'sleepclaw.sqlite'));
    dailyBackup(home, db);
    db.close();
    save('sleepclaw.sqlite', 'synthetic damaged database to restore');
  }
}
if (broken) save('sleepclaw.sqlite', 'synthetic invalid SQLite');
if (ai) {
  save('synthetic.xml', syntheticHealth(currentNight(new Date(), [])));
  save('no-sleep.xml', '<HealthData/>');
}
const url = 'http://127.0.0.1:9337/json/list';
if (
  await fetch(url)
    .then(() => true)
    .catch(() => false)
)
  throw new Error('TEST_PORT_IN_USE');
const model = ai ? await fixtureProvider() : undefined;
const cleanEnv = Object.fromEntries(
  Object.entries(process.env).filter(
    ([key]) =>
      !/(?:API.?KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL|(?:^|_)PROXY$|^NODE_OPTIONS$|^ELECTRON_RUN_AS_NODE$)/i.test(key)
  )
);
const child = spawn(binary, [], {
  windowsHide: true,
  stdio: 'ignore',
  env: { ...cleanEnv, SLEEPCLAW_UI_TEST: '1', SLEEPCLAW_HOME: home },
});
console.log('Output: ' + home);
let client: WebSocket | undefined;
let seq = 0;
const pending = new Map<number, (v: any) => void>();
const errors: string[] = [];
async function connect() {
  for (let attempt = 0; attempt < 180; attempt++) {
    if (child.exitCode !== null) throw new Error('Packaged app exited: ' + child.exitCode);
    const pages = await fetch(url)
      .then(r => r.json() as Promise<{ type: string; url: string; webSocketDebuggerUrl: string }[]>)
      .catch(() => []);
    const target = pages.find(p => p.type === 'page' && p.url.startsWith('file:') && p.url.includes('app.asar'));
    if (target) {
      client = new WebSocket(target.webSocketDebuggerUrl);
      client.onmessage = e => {
        const m = JSON.parse(String(e.data));
        if (m.id) {
          pending.get(m.id)?.(m);
          pending.delete(m.id);
        }
        if (m.method === 'Runtime.exceptionThrown')
          errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
      };
      await new Promise<void>((ok, fail) => {
        client!.onopen = () => ok();
        client!.onerror = () => fail(Error('CONNECT_FAILED'));
      });
      await command('Runtime.enable', {});
      return;
    }
    await delay(160);
  }
  throw Error('NO_WINDOW');
}
function command(method: string, params: Record<string, unknown>): Promise<any> {
  return new Promise((resolve, reject) => {
    const id = ++seq;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(Error('timeout: ' + method));
    }, 30000);
    pending.set(id, msg => {
      clearTimeout(timer);
      if (msg.error) reject(Error(msg.error.message));
      else resolve(msg.result);
    });
    client!.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression: string) {
  const v = await command('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
    userGesture: true,
  });
  if (v.exceptionDetails) throw Error(v.exceptionDetails.exception?.description ?? 'UI evaluation failed');
  return v.result.value;
}
async function waitFor(test: string) {
  for (let i = 0; i < 120; i++) {
    if (await evaluate(test)) return;
    if (errors.length) throw Error(errors[0]);
    await delay(70);
  }
  throw Error('Missing ' + test + ' on ' + (await evaluate('document.body.innerText.slice(0,300)')));
}
const q = (selector: string) => 'document.querySelector(' + JSON.stringify(selector) + ')';
const pageBusy = (name: string) => waitFor(q('.app[data-page="' + name + '"]') + '!=null');
const page = (name: string) =>
  waitFor(q('.app[data-page="' + name + '"]') + '!=null && !document.querySelector(".viewport[aria-busy=true]")');
async function click(selector: string) {
  await waitFor(q(selector) + '!=null && !' + q(selector) + '.disabled');
  await evaluate(q(selector) + '.scrollIntoView({block:"nearest"})');
  await delay(55);
  const { x, y } = await evaluate(
    '(()=>{let b=' + q(selector) + '.getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+b.height/2}})()'
  );
  await command('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await command('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  await delay(90);
}
const label = (name: string) => click('button[aria-label="' + name + '"]');
async function request(method: string, p: object = {}) {
  return evaluate(
    'window.sleepclaw.request(' + JSON.stringify(method) + ',' + JSON.stringify(p) + ').then(()=>true)'
  );
}
async function shot(name: string) {
  await evaluate('document.fonts.ready.then(()=>true)');
  await delay(195);
  const stats = await evaluate(
    '({width:innerWidth,height:innerHeight,overflow:document.querySelector(".viewport").scrollWidth-document.querySelector(".viewport").clientWidth,scroll:document.querySelector(".viewport").scrollHeight-document.querySelector(".viewport").clientHeight,broken:[...document.images].some(img=>!img.naturalWidth),unlabeled:document.querySelectorAll("button:is(.ib,.ibp):not([title][aria-label])").length})'
  );
  console.log(name, JSON.stringify(stats));
  assert.equal(stats.overflow, 0);
  assert.equal(stats.unlabeled, 0);
  assert.equal(stats.broken, false);
  // The hidden compositor may still have the frame before the most recent navigation.
  await request('capturePreview');
  await delay(140);
  await request('capturePreview');
  copyFileSync(join(home, 'ui-preview.png'), join(home, name + '.png'));
}
async function typeInto(selector: string, text: string) {
  await click(selector);
  await command('Input.insertText', { text });
}
async function drop(name: string, preview = false) {
  const data = { items: [], files: [join(home, name)], dragOperationsMask: 1 };
  const send = (type: string) => command('Input.dispatchDragEvent', { type, x: 150, y: 240, data });
  await send('dragEnter');
  await send('dragOver');
  if (preview) {
    await waitFor(q('.drop') + '!=null');
    await shot('drop');
  }
  await send('drop');
}
async function exportFile(id: string, format: 'pdf' | 'md', name: string) {
  const result = await evaluate('window.sleepclaw.exportReport(' + JSON.stringify(id) + ',"' + format + '")');
  assert.equal(result.status, 'saved');
  copyFileSync(join(home, 'ui-report.' + format), join(home, name + '.' + format));
}
try {
  await connect();
  await waitFor('document.querySelector(".app[data-page]")!==null');
  if (day2 || restore) {
    if (restore) {
      await page('broken');
      await shot('restore');
      await click('.center .pill');
      await page('checkin');
      assert.ok(existsSync(join(home, 'recovery')));
    }
    await page('checkin');
    await shot('checkin');
    await click('.chips button:first-child');
    await page('today');
    await shot('returning');
    await click('.chips button:nth-child(4)');
    await page('add');
    await shot('no-last-night');
    await click('.add-record .actions .tx:last-child');
    await page('question');
    for (let step = 0; step < 3; step++) {
      await label('跳过');
      if (step < 2) await page('question');
    }
    await page('night');
    await shot('skipped');
    assert.equal(
      await evaluate(
        'window.sleepclaw.request("state").then(s=>s.past.find(n=>n.investigationId===s.active.id).row.tried?.checkin)'
      ),
      'helped'
    );
    await label('以前');
    await page('past');
    await shot('past-tried');
  } else if (broken) {
    await page('broken');
    await shot('broken');
    await click('.center button');
    await page('today');
    assert.ok(existsSync(join(home, 'recovery')));
  } else if (model) {
    await page('today');
    await click('.chips button:nth-child(2)');
    await page('add');
    await drop('no-sleep.xml', true);
    await waitFor(q('.amber') + '!=null');
    await shot('failed-import');
    await drop('synthetic.xml');
    await page('confirm');
    await shot('confirm');
    assert.match(await evaluate('document.body.innerText'), /Apple Watch/);
    await click('.confirm .actions .tx');
    await page('pick');
    await shot('pick');
    await label('自己定时间');
    await page('range');
    await shot('range');
    await label('上一步');
    await page('pick');
    await label('上一步');
    await page('confirm');
    await click('.confirm .pill');
    await page('question');
    await shot('question');
    await label('直接看结果');
    await page('night');
    await shot('measured');
    assert.match(await evaluate('document.body.innerText'), /7 小时/);
    await click('.connect');
    await page('settings');
    await click('.settings .actions .tx');
    await label('自定义');
    await shot('api-custom');
    await typeInto('input[type=url]', model.config.baseUrl);
    await typeInto('.api-card input[maxlength="200"]', model.config.model);
    await typeInto('input[type=password]', model.config.apiKey);
    model.fail(401);
    await label('连接');
    await waitFor(q('.api-card .danger') + '!=null');
    await shot('key-failed');
    model.fail(200);
    await label('连接');
    await waitFor(q('.model-row') + '!=null');
    await shot('signed-in');
    model.slow(1150);
    await label('上一步');
    await pageBusy('working');
    await shot('working');
    await page('night');
    model.slow(0);
    await shot('ai-night');
    assert.match(await evaluate('document.body.innerText'), /你说醒来有点累/);
    await click('.evidence-toggle');
    await shot('ai-evidence');
    await click('.evidence-toggle');
    await label('好');
    model.fail(401);
    await typeInto('.ask input', '明早应该记下什么？');
    await click('.ask .ibp');
    await waitFor(q('.sent .danger') + '!=null');
    await shot('chat-failed');
    model.fail(200);
    await label('再发一次');
    await waitFor(q('.chat .reply') + '!=null');
    await page('night');
    await shot('chat');
    await label('以前');
    await page('past');
    await shot('past-data');
    await label('出报告');
    await page('select');
    await shot('select-data');
    model.slow(1600);
    await click('.selection-bar .pill');
    await pageBusy('writing');
    await shot('writing');
    await label('取消');
    await page('select');
    await waitFor('document.querySelectorAll("[aria-checked=true]").length===7');
    model.slow(0);
    await label('取消');
    await page('past');
    await click('.month .night-row:not(.unseen)');
    await page('night');
    await label('更多');
    await click('[role="menuitem"]:nth-last-child(3)');
    await page('select');
    await click('.selection-bar .pill');
    await page('report');
    await shot('one-report');
    await waitFor(q('.next button') + '!=null');
    await click('.next button');
    await waitFor(q('[role=status]') + '!=null');
    await shot('accepted');
    const id = await evaluate('window.sleepclaw.request("state").then(s=>s.openReportId)');
    await exportFile(id, 'pdf', 'one-via-ui');
    await exportFile(id, 'md', 'one-via-ui');
    await label('设置');
    await label('深色');
    await click('.brand');
    await page('night');
    await shot('dark-night');
    await label('以前');
    await page('past');
    await shot('dark-past');
    await click('.month .night-row.unseen');
    await page('confirm');
    await click('.confirm .pill');
    await page('question');
    await shot('ai-followup');
    assert.match(await evaluate('document.body.innerText'), /听到了什么/);
    await label('设置');
    await label('English');
    await request('testBounds', { width: 424, height: 700 });
    await click('.brand');
    await page('night');
    await shot('dark-night-en');
    await label(strings.en.app.past);
    await page('past');
    await shot('dark-past-en');
    assert.equal(model.invalid(), false);
  } else if (reports) {
    await label('以前');
    await page('past');
    await shot('reports');
    for (const [i, id] of reportIds.entries()) {
      await click('.report-list .rows button:nth-child(' + (3 - i) + ')');
      await page('report');
      await shot('report-' + i);
      assert.equal(await evaluate('!!document.querySelector(".report .amber")'), false);
      await exportFile(id, 'pdf', 'report-' + i);
      await exportFile(id, 'md', 'report-' + i);
      await label('上一步');
      await page('past');
    }
  } else {
    await page('today');
    await shot('first');
    assert.equal(await evaluate('document.querySelectorAll(".topbar nav button").length'), 1);
    await label('说点别的');
    await shot('custom');
    await click('.chips button:nth-child(2)');
    await page('add');
    await shot('import');
    await label('怎么导出');
    await shot('help');
    await click('.add-record .actions .tx:last-child');
    await page('question');
    await shot('basic');
    await click('.chips button:nth-child(6)');
    await click('.actions .ibp');
    await page('question');
    await label('跳过');
    await page('question');
    await label('直接看结果');
    await page('night');
    await shot('night');
    await label('好');
    await click('.evidence-toggle');
    await shot('evidence');
    await click('.answer-row .ib');
    await click('.editing .chip:nth-child(3)');
    await waitFor(q('.amber') + '!==null');
    await shot('stale');
    await label('更新');
    await page('night');
    await label('更多');
    await shot('menu');
    await click('[role=menuitem]:last-child');
    await page('today');
    await shot('undo');
    await label('撤销');
    await page('night');
    await label('以前');
    await page('past');
    await shot('past');
    await label('出报告');
    await page('select');
    await shot('select');
    await click('.selection-bar .pill');
    await page('report');
    await shot('local');
    const reportId = await evaluate('window.sleepclaw.request("state").then(s=>s.openReportId)');
    await exportFile(reportId, 'pdf', 'local');
    await exportFile(reportId, 'md', 'local');
    await label('设置');
    await page('settings');
    await shot('settings');
    await click('.settings .actions .tx');
    await shot('api');
    assert.ok(await evaluate('!!document.querySelector("input[type=password][autocomplete=off]")'));
    await label('深色');
    await label('English');
    await shot('dark-en');
    await request('testBounds', { width: 400, height: 640 });
    await shot('small');
    await click('.brand');
    await page('night');
    await shot('small-night');
  }
  assert.deepEqual(errors, []);
  console.log('Synthetic desktop checks passed.');
} catch (e) {
  console.error(errors.slice(0, 2));
  throw e;
} finally {
  if (client?.readyState === WebSocket.OPEN) {
    client.send(JSON.stringify({ id: ++seq, method: 'Page.close', params: {} }));
    client.close();
  }
  await Promise.race([new Promise(resolve => child.once('exit', resolve)), delay(2500)]);
  if (child.exitCode === null) child.kill();
  await model?.close();
}
