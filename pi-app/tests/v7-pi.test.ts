import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SleepApp } from '../src/controller.js';
import { fixtureProvider } from './v7-provider.js';

test(
  'desktop Pi turns use scoped data and no tools after configuration, including retry, chat and cancellation',
  { timeout: 30000 },
  async t => {
    const home = mkdtempSync(join(tmpdir(), 'sleepclaw-v7-pi-'));
    const model = await fixtureProvider();
    const app = new SleepApp(home, undefined, { desktop: true });
    t.after(async () => {
      await app.close();
      await model.close();
      rmSync(home, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 });
    });
    let state = await app.request('configure', model.config);
    assert.equal(state.configured, true);
    assert.ok(!readFileSync(join(home, 'settings.json'), 'utf8').includes(model.config.apiKey));
    assert.ok(!JSON.stringify(state).includes(model.config.apiKey));
    await app.request('startNight', { feeling: 'a_bit_tired' });
    state = await app.request('chooseNight');
    assert.equal(state.question?.ai, true);
    assert.equal(state.question?.topic, 'night_noise');
    state = await app.request('nightResult');
    assert.match(state.reports[0].aiInterpretation ?? '', /声音/);
    state = await app.request('askNight', { text: '怎么记？' });
    assert.deepEqual(
      state.messages.map(m => m.role),
      ['user', 'assistant']
    );
    const nightIds = [state.active!.night];
    model.wrongOnce();
    state = await app.request('reportCreate', { nightIds });
    const id = state.openReportId;
    assert.equal(state.sleepReports![0].status, 'complete');
    assert.equal(model.calls.filter(c => c === 'report').length, 2);
    state = await app.request('reportAsk', { id, text: '然后呢？' });
    assert.equal(state.reportMessages?.length, 2);
    assert.equal(state.messages.length, 2);
    state = await app.request('reportAction', { id, index: 0 });
    assert.match(state.reports[0].action, /手机/);
    assert.equal(state.feedback.at(-1)?.choice, 'accepted');
    model.slow(500);
    const count = model.calls.length;
    const writing = app.request('reportCreate', { nightIds });
    const rejects = assert.rejects(writing, /CANCELLED/);
    for (let i = 0; i < 150 && model.calls.length === count; i++) await new Promise(r => setTimeout(r, 15));
    assert.equal(model.calls.at(-1), 'report');
    await app.request('cancel');
    await rejects;
    assert.equal(app.snapshot().sleepReports!.length, 1);
    model.slow(0);
    model.fail(401);
    state = await app.request('nightResult');
    assert.equal(state.active?.aiFailure, 'AUTH_FAILED');
    assert.equal(state.reports[0].aiInterpretation, undefined);
    assert.equal(model.invalid(), false);
  }
);
