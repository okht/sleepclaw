import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { Night } from '../src/renderer/screens/Night.js';
import { Past, Writing } from '../src/renderer/screens/Past.js';
import { ReportPage } from '../src/renderer/screens/Report.js';
import { ReportPrint } from '../src/renderer/ReportPrint.js';
import { StageChart } from '../src/renderer/components/StageChart.js';
import { Toast } from '../src/renderer/components/ui.js';
import { reportFacts } from '../src/domain/sleep-report.js';
import { completed, investigation, nightReport, rendered, row, saved, screen } from './v7-render.js';
import { fixtureRows } from './v7-fixture.js';
import type { AppSnapshot } from '../src/shared/types.js';

function night(data: Partial<AppSnapshot> = {}) {
  return rendered(h(Night, { ...screen('night', completed(data)), selectNight() {} }));
}
test('night summary, stage chart description, suggestion, local upgrade and collapsed evidence', () => {
  const html = night();
  assert.match(html, /醒来还有点累/);
  assert.match(html, /睡前关窗/);
  assert.match(html, /aria-label="睡眠图[^"]*23:15[^"]*06:45[^"]*02:00/);
  assert.match(html, /用 AI 再看一遍/);
  assert.match(html, /aria-expanded="false"/);
  assert.doesNotMatch(html, /class="evidence"|class="ask"|评分|问卷/);
  const bed = rendered(h(StageChart, { row: { ...row, kind: 'inBedOnly', stages: [] }, l: 'zh' }));
  assert.match(bed, /stroke-dasharray/);
  assert.doesNotMatch(bed, /stage-connector/);
});
test('stale result, model fallback and expired session each point to the correct recovery action', () => {
  const stale = night({ reports: [{ ...nightReport, status: 'stale' }] });
  assert.match(stale, /信息改了|改成了/);
  assert.match(stale, /aria-label="更新"/);
  assert.match(stale, /醒来还有点累/);
  assert.match(night({ active: { ...investigation, aiFailure: 'AI_FAILED' } }), /这次没有 AI 解读/);
  assert.match(night({ active: { ...investigation, aiFailure: 'AUTH_FAILED' } }), /要重新登录/);
});
test('a failed message persists, retry is named and user text stays plain', () => {
  const html = night({
    configured: true,
    reports: [{ ...nightReport, aiInterpretation: 'synthetic' }],
    messages: [{ id: 'm', role: 'user', text: '<b>问</b>', failed: true }],
  });
  assert.match(html, /没发出去/);
  assert.match(html, /aria-label="再发一次"/);
  assert.match(html, /&lt;b&gt;问&lt;\/b&gt;/);
  assert.match(html, /role="log"/);
  assert.match(html, /class="ask"/);
  assert.match(rendered(h(Toast, { text: '已删除', icon: 'undo', label: '撤销' })), /role="status"/);
});
test('past, selected nights and report progress have separate controls', () => {
  const state = completed({ sleepReports: [saved()] });
  const props = { ...screen('past', state), selected: [row.id], setSelected() {} };
  assert.match(rendered(h(Past, props)), /report-list/);
  props.route.page = 'select';
  const selecting = rendered(h(Past, props));
  assert.match(selecting, /role="checkbox" aria-checked="true"/);
  assert.doesNotMatch(selecting, /report-list/);
  assert.equal(selecting.match(/class="chip on"/g)?.length, 1);
  const working = rendered(h(Writing, { ...screen('writing', state), rows: [row] }));
  assert.match(working, /role="status"/);
  assert.match(working, /aria-label="取消"/);
});
for (const one of [true, false])
  test('report provides figures, provenance and A4 pages, single=' + one, () => {
    const report = saved(one);
    const props = { screen: screen('report', completed()), report, save() {} };
    const html = rendered(h(ReportPage, props));
    assert.ok(html.includes(report.writing!.headline));
    assert.match(html, /Apple Watch/);
    assert.match(html, /aria-label="导出"/);
    assert.match(html, one ? /class="section timing"/ : /class="section diary"/);
    const print = rendered(h(ReportPrint, { report }));
    assert.equal(print.match(/<footer/g)?.length, one ? 2 : 3);
    assert.doesNotMatch(print, /<button/);
    report.writing = undefined;
    report.status = 'local';
    assert.match(rendered(h(ReportPage, props)), /连上 AI，写出结论/);
    report.status = 'failed';
    report.changed = 1;
    const failed = rendered(h(ReportPage, props));
    assert.match(failed, /这次没写出结论/);
    assert.match(failed, /1 晚改过/);
  });
test('self-reports do not paint a sleep graph and missing measures have no placeholder', () => {
  const report = saved();
  const items = fixtureRows
    .slice(-2)
    .map(n => ({ id: n.id, label: n.label, kind: 'saidOnly' as const, feeling: n.feeling, said: n.said }));
  report.facts = reportFacts(
    items,
    items.map(n => n.id),
    'zh'
  );
  report.nightIds = items.map(n => n.id);
  report.status = 'local';
  report.writing = undefined;
  const html = rendered(h(ReportPage, { screen: screen('report', completed()), report, save() {} }));
  assert.doesNotMatch(html, /class="bands|class="stage-chart|class="section week|>—<|>--</);
  assert.match(html, /有点累|精神/);
  assert.equal(rendered(h(ReportPrint, { report })).match(/<footer/g)?.length, 1);
  assert.match(html, /self-reported/);
});
