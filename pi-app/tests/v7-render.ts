import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ReactElement } from 'react';
import type { AppSnapshot, Investigation, Language, Report, SleepCandidate } from '../src/shared/types.js';
import type { SleepReport } from '../src/shared/night.js';
import type { Page, Screen } from '../src/renderer/route.js';
import { copy } from '../src/renderer/i18n.js';
import { oneFacts, weekFacts, oneWriting, weekWriting } from './v7-fixture.js';

export const fixed = '2026-12-13T08:00:00+08:00';
export const row = oneFacts.nights[0];
export const watch: SleepCandidate = { id: 'watch', source: row.source!, row, asleepMinutes: 420, ...row.range! };
export const investigation: Investigation = {
  id: 'i',
  night: row.id,
  language: 'zh',
  step: 'result',
  goal: 'synthetic',
  scope: 'main',
  createdAt: fixed,
  status: 'reported',
  revision: 1,
  ...row.range,
  source: row.source,
};
export const nightReport: Report = {
  id: 'result',
  investigationId: 'i',
  sleepEpisodeId: 'i',
  revision: 1,
  factRevision: 1,
  language: 'zh',
  createdAt: fixed,
  title: row.label,
  summary: '醒来还有点累。',
  metrics: [],
  dimensions: [],
  score: null,
  scoreVersion: 'unscored-v1',
  limitations: [],
  action: '睡前关窗',
  status: 'complete',
  markdown: '',
  nightRow: row,
};
export function snapshot(overrides: Partial<AppSnapshot> = {}): AppSnapshot {
  return {
    language: 'zh',
    configured: false,
    busy: false,
    investigations: [],
    feedback: [],
    reports: [],
    candidates: [],
    facts: [],
    imports: [],
    messages: [],
    ...overrides,
  };
}
export function completed(overrides: Partial<AppSnapshot> = {}): AppSnapshot {
  return snapshot({
    active: investigation,
    investigations: [investigation],
    reports: [nightReport],
    candidates: [watch],
    past: [{ id: row.id, row, scope: 'main', investigationId: 'i', reportId: 'result', candidateId: 'watch' }],
    ...overrides,
  });
}
export function saved(single = false): SleepReport {
  const facts = single ? oneFacts : weekFacts;
  return {
    id: 'saved',
    language: 'zh',
    status: 'complete',
    nightIds: facts.nights.map(n => n.id),
    inputHash: 'test',
    facts,
    model: 'test',
    createdAt: fixed,
    writing: single ? oneWriting : weekWriting,
  };
}
export function screen(page: Page, state = snapshot(), l: Language = state.language): Screen {
  return {
    route: { page },
    state,
    s: copy[l],
    l,
    go() {},
    back() {},
    run: async () => undefined,
    importFile() {},
    connect() {},
  };
}
export function rendered(element: ReactElement) {
  const html = renderToStaticMarkup(element);
  assert.doesNotMatch(html, /[·•]|\{\{\w+\}\}|>undefined<|NaN|Infinity/);
  for (const [button] of html.matchAll(/<button\b[^>]+>/g)) {
    if (!/class="ibp?\b/.test(button)) continue;
    const label = button.match(/aria-label="([^"]+)"/)?.[1];
    assert.ok(label, 'icon button needs a name');
    assert.ok(button.includes('title="' + label + '"'), 'icon button needs the same tooltip');
  }
  for (const [svg] of html.matchAll(/<svg\b[^>]*role="img"[^>]*>/g)) assert.match(svg, /aria-label="[^"]+"/);
  return html;
}
