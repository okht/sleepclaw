import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { Header } from '../src/renderer/App.js';
import { Icon } from '../src/renderer/components/Icon.js';
import { Settings } from '../src/renderer/screens/Settings.js';
import { rendered, screen, snapshot } from './v7-render.js';

for (const l of ['zh', 'en'] as const) {
  test('settings uses a closed gear and light appearance keeps the sun in ' + l, () => {
    const props = screen('settings', snapshot({ language: l }));
    const header = rendered(h(Header, { screen: props, home() {}, settings() {} }));
    const page = rendered(h(Settings, props));
    const gear = rendered(h(Icon, { name: 'settings' }));
    const sun = rendered(h(Icon, { name: 'sun', size: 18 }));
    assert.match(gear, /<path d="[^"]+[Zz]"/);
    assert.ok(header.includes(`aria-label="${props.s.app.settings}">${gear}</button>`));
    assert.ok(page.includes(`aria-label="${props.s.settings.light}">${sun}</button>`));
  });

  test('six settings groups, protected key and alternative providers in ' + l, () => {
    const props = screen('settings', snapshot({ language: l, subscription: { status: 'signed-out', models: [] } }));
    const page = rendered(h(Settings, props));
    assert.equal(page.match(/<section/g)?.length, 6);
    assert.equal(page.match(/<h1/g)?.length, 1);
    for (const label of [
      'signIn',
      'notConnected',
      'otherWays',
      'records',
      'appearance',
      'language',
      'about',
      'notices',
    ] as const)
      assert.ok(page.includes(props.s.settings[label]), label);
    assert.doesNotMatch(page, /type="password"/);
    const card = rendered(h(Settings, { ...props, showKey: true }));
    const secret = card.match(/<input[^>]*type="password"[^>]*>/i)?.[0] ?? '';
    assert.match(secret, /autocomplete="off"/i);
    assert.match(card, /Anthropic/);
    assert.match(card, /OpenAI/);
    assert.ok(card.includes(props.s.settings.custom));
  });
  test('sign-in, authentication failure, expired, active subscription and API model in ' + l, () => {
    const props = screen(
      'settings',
      snapshot({ language: l, subscription: { status: 'signing-in', models: [], canOpenBrowser: true } })
    );
    const t = props.s.settings;
    const loading = rendered(h(Settings, props));
    assert.ok(loading.includes(t.signingIn) && loading.includes(t.reopen) && loading.includes(t.noRedirect));
    assert.ok(loading.includes(props.s.app.cancel));
    props.state.subscription = { status: 'expired', models: [] };
    assert.ok(rendered(h(Settings, props)).includes(props.s.night.signInAgain));
    props.state.configured = true;
    props.state.subscription = { status: 'signed-in', models: [{ id: 's', name: 'Synthetic' }] };
    props.state.model = { provider: 'openai-codex', model: 's', authMode: 'chatgpt' };
    const signed = rendered(h(Settings, props));
    assert.ok(signed.includes(t.connected) && signed.includes('Synthetic') && signed.includes(t.signOut));
    props.state.model = { provider: 'openai', model: 'synthetic-api' };
    const api = rendered(h(Settings, props));
    assert.ok(api.includes('OpenAI') && api.includes('synthetic-api'));
    assert.ok(!api.includes(t.signIn));
  });
}
test('a source can be removed without exposing its full path', () => {
  const state = snapshot({
    imports: [
      {
        id: 'imp',
        importedAt: '2026-12-14',
        name: 'export.zip',
        sources: ['Watch'],
        recordCount: 1,
        duplicateCount: 0,
        warnings: [],
        start: '2026-12-11',
        end: '2026-12-12',
      },
    ],
  });
  const html = rendered(h(Settings, screen('settings', state)));
  assert.match(html, /移除 export.zip/);
  assert.match(html, /12月11日/);
});
