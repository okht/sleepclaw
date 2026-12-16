import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { expected } = require('../scripts/fonts.cjs') as { expected: Record<string, string> };
const assets = new URL('../src/renderer/assets/', import.meta.url);

test('v7 official five fonts are unmodified and within budget, with original license', () => {
  let bytes = 0,
    files = 0;
  for (const [name, digest] of Object.entries(expected)) {
    const data = readFileSync(new URL('fonts/' + name, assets));
    assert.equal(createHash('sha256').update(data).digest('hex'), digest);
    if (name.endsWith('.ttf')) {
      bytes += data.length;
      files++;
    } else assert.match(data.toString('utf8'), /HarmonyOS Sans Fonts License/);
  }
  assert.equal(files, 5);
  assert.ok(bytes < 20 * 1024 * 1024);
});
test('v7 Latin glyphs precede SC, all weights and ranges match design', () => {
  const styles = readFileSync(new URL('tokens.css', assets), 'utf8');
  assert.match(styles, /--sans: 'HarmonyOS Sans', 'HarmonyOS Sans SC'/);
  assert.equal((styles.match(/unicode-range: U\+0020-007E, U\+2014, U\+2192/g) ?? []).length, 3);
  assert.match(styles, /font-variant-numeric:\s*tabular-nums/);
  assert.doesNotMatch(readFileSync(new URL('../package.json', import.meta.url), 'utf8'), /fontsource/);
});
