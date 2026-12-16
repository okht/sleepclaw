import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import tokens from '../../docs/redesign-v7/assets/tokens.json' with { type: 'json' };
import { icons } from '../src/renderer/components/icons';
import { IconButton } from '../src/renderer/components/ui';
import { copy } from '../src/renderer/i18n';

test('v7 palettes match the approved handoff', () => {
  const css = readFileSync(new URL('../src/renderer/assets/tokens.css', import.meta.url), 'utf8');
  for (const theme of ['light', 'dark'] as const) {
    const block = css.split(`[data-theme="${theme}"]`)[1].split('}')[0];
    for (const [key, value] of Object.entries(tokens.color[theme]))
      assert.ok(block.includes(`--${key}: ${value};`), key);
  }
});
test('v7 line icons use exact geometry, button labels are required and visible to assistive tech', () => {
  assert.equal(Object.keys(icons).length, 25);
  for (const [name, parts] of Object.entries(icons)) {
    const svg = readFileSync(new URL(`../../docs/redesign-v7/assets/icons/${name}.svg`, import.meta.url), 'utf8');
    for (const { type, ...props } of parts)
      for (const [k, v] of Object.entries(props)) assert.ok(svg.includes(`${k}="${v}"`), name + type);
  }
  const html = renderToStaticMarkup(createElement(IconButton, { icon: 'pen', label: 'Edit' }));
  assert.match(html, /aria-label="Edit"/);
  assert.match(html, /title="Edit"/);
  // @ts-expect-error Icon-only controls must expose their meaning.
  createElement(IconButton, { icon: 'pen' });
});
test('v7 language bundles have identical keys and no blank copy', () => {
  function keys(value: unknown): string[] {
    if (typeof value === 'string') {
      assert.ok(value.trim());
      assert.doesNotMatch(value, /[·•]/);
      return [];
    }
    return Object.entries(value as object)
      .flatMap(([k, v]) => [k, ...keys(v).map(a => k + '.' + a)])
      .sort();
  }
  assert.deepEqual(keys(copy.zh), keys(copy.en));
});
