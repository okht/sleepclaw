import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { Header } from '../src/renderer/App.js';
import { Today, Launch, Broken, Question, Working } from '../src/renderer/screens/Today.js';
import {
  AddRecord,
  Confirm,
  CustomRange,
  DropOverlay,
  Importing,
  PickSleep,
} from '../src/renderer/screens/Records.js';
import { nightQuestions } from '../src/domain/questions.js';
import { completed, fixed, investigation, rendered, screen, snapshot, watch } from './v7-render.js';

for (const l of ['zh', 'en'] as const) {
  test('first launch and a single accessible morning prompt in ' + l, () => {
    assert.match(rendered(h(Launch)), /<img/);
    const props = screen('today', snapshot({ language: l }));
    const header = rendered(h(Header, { screen: props, home() {}, settings() {} }));
    assert.equal(header.includes('aria-label="' + props.s.app.past + '"'), false);
    assert.ok(header.includes(props.s.app.settings));
    const html = rendered(h(Today, props));
    assert.equal(html.match(/<h1/g)?.length, 1);
    assert.ok(html.includes(props.s.today.question));
    assert.equal(html.match(/class="chip"/g)?.length, 4);
    assert.equal(html.match(/<button/g)?.length, 5);
    assert.ok(html.includes(props.s.today.other));
    assert.doesNotMatch(html, /progressbar|<textarea|<input|<nav/);
    const past = rendered(
      h(Header, { screen: screen('today', completed({ language: l })), home() {}, settings() {} })
    );
    assert.ok(past.includes(props.s.app.past));
  });
  test('the next day check-in names the suggestion and offers three choices in ' + l, () => {
    const props = screen('checkin', completed({ language: l }));
    props.route.reportId = 'result';
    const html = rendered(h(Today, props));
    assert.equal(html.match(/<button/g)?.length, 3);
    assert.ok(html.includes('睡前关窗'));
    for (const word of [props.s.today.helped, props.s.today.unhelpful, props.s.today.later])
      assert.ok(html.includes(word));
  });
  test('local, AI and offline follow-up variants in ' + l, () => {
    const question = { id: 'q', ...nightQuestions(l)[0] };
    const props = screen('question', completed({ language: l, question }));
    const html = rendered(h(Question, props));
    assert.equal(html.match(/class="chip"/g)?.length, 7);
    assert.ok(html.includes(props.s.app.seeResult));
    assert.ok(html.includes(props.s.app.skip));
    assert.ok(!html.includes(props.s.questions.aiDown));
    props.state.question = { ...question, ai: true, options: ['A', 'B'], multi: false };
    assert.match(rendered(h(Question, props)), /class="focus"/);
    props.state.active = { ...investigation, aiFailure: 'AI_FAILED' };
    assert.ok(rendered(h(Question, props)).includes(props.s.questions.aiDown));
    const working = rendered(h(Working, props));
    assert.match(working, /role="status"/);
    assert.ok(working.includes(props.s.app.cancel));
  });
}
test('recovery does not offer an unreadable backup', () => {
  const props = screen('broken', snapshot({ recovery: {} }));
  const html = rendered(h(Broken, props));
  assert.ok(!html.includes(props.s.broken.useBackup));
  assert.ok(html.includes(props.s.broken.startOver));
  props.state.recovery = { backupAt: fixed };
  assert.ok(rendered(h(Broken, props)).includes(props.s.broken.useBackup));
});
test('no import, invalid file, previous export, reading and drag targets', () => {
  const props = screen('add');
  const t = props.s.record;
  const first = rendered(h(AddRecord, props));
  assert.ok(first.includes(t.import) && first.includes(t.howTo) && first.includes(t.notNow));
  assert.ok(!first.includes(t.change));
  props.route.failed = true;
  assert.ok(rendered(h(AddRecord, props)).includes(t.noSleepInFile));
  const later = rendered(h(AddRecord, screen('add', completed())));
  assert.ok(later.includes(t.change) && later.replace(/\u00a0/g, ' ').includes(t.importNew));
  assert.ok(!later.includes('class="amber'));
  const reading = rendered(
    h(Importing, { ...props, route: { page: 'importing', file: 'export.zip' }, progress: 1234 })
  );
  assert.match(reading, /export.zip/);
  assert.ok(reading.includes(t.cancelImport));
  assert.ok(rendered(h(DropOverlay, { label: t.dropToImport })).includes(t.dropToImport));
});
test('confirmation, multiple sources, in-bed outline, and custom range', () => {
  const props = screen('confirm', completed());
  props.route.candidate = watch;
  const html = rendered(h(Confirm, props));
  assert.match(html, /Apple Watch/);
  assert.match(html, /23:15/);
  props.state.candidates.push({
    ...watch,
    id: 'phone',
    source: 'iPhone',
    row: { ...watch.row!, kind: 'inBedOnly', source: 'iPhone', asleep: undefined },
  });
  const pick = rendered(h(PickSleep, props));
  assert.match(pick, /stroke-dasharray/);
  assert.match(pick, /iPhone/);
  const range = rendered(h(CustomRange, { ...props, route: { page: 'range', returnTo: props.route } }));
  assert.equal(range.match(/type="datetime-local"/g)?.length, 2);
  assert.match(range, /role="group"/);
});
