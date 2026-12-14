import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { parseWindowTheme, windowBounds, titleBarOverlay, windowChromeOptions, WINDOW_TITLEBAR_HEIGHT } from '../src/window-chrome.js';

test('Windows removes the native title strip while retaining window controls and resizing', () => {
  const options = windowChromeOptions('dark', 'win32');
  assert.equal(options.titleBarStyle, 'hidden');
  assert.equal(options.frame, true);
  assert.equal(options.resizable, true);
  assert.deepEqual(options.titleBarOverlay, { color: '#0f1013', symbolColor: '#edece8', height: 40 });
  assert.equal(options.backgroundColor, '#0f1013');
});

test('light and dark title controls use matching surfaces and a stable safe-area height', () => {
  const css = readFileSync(new URL('../src/renderer/assets/tokens.css', import.meta.url), 'utf8');
  for (const theme of ['dark', 'light'] as const) {
    const options = windowChromeOptions(theme, 'win32');
    const overlay = titleBarOverlay(theme);
    assert.equal(overlay.height, WINDOW_TITLEBAR_HEIGHT);
    assert.equal(overlay.color, options.backgroundColor);
    assert.notEqual(overlay.color, overlay.symbolColor);
    const themeBlock = css.split(`[data-theme="${theme}"]`)[1].split('}')[0];
    assert.equal(themeBlock.match(/--paper:\s*(#[a-f0-9]+)/)?.[1], overlay.color);
  }
  assert.deepEqual(titleBarOverlay('light'), { color: '#f6f5f2', symbolColor: '#18181b', height: 40 });
  const changed = titleBarOverlay('dark');
  changed.color = '#ff0000';
  assert.equal(titleBarOverlay('dark').color, '#0f1013');
});

test('macOS retains native traffic lights without the Windows overlay API', () => {
  const options = windowChromeOptions('light', 'darwin');
  assert.equal(options.titleBarStyle, 'hidden');
  assert.equal(options.titleBarOverlay, undefined);
  assert.equal(options.frame, true);
});

test('window theme IPC accepts only an explicit light or dark theme', () => {
  assert.equal(parseWindowTheme({ theme: 'light' }), 'light');
  assert.equal(parseWindowTheme({ theme: 'dark' }), 'dark');
  for (const params of [undefined, null, false, 'dark', [], {}, { theme: 'system' }, { theme: '#fff' }, { theme: 0 }, { theme: 'dark', height: 999 }, Object.create({ theme: 'dark' })]) {
    assert.throws(() => parseWindowTheme(params), { message: 'INVALID_WINDOW_THEME' });
  }
});

test('v7 reachable bounds and display persistence',()=>{
  for(const height of [1080,768,720]) {
    const screen={x:0,y:0,width:1920,height};
    const b=windowBounds(screen);
    assert.equal(b.height,Math.min(840,height));
    assert.equal(b.x,720);assert.equal(b.width,480);
    assert.equal(b.maximizable,false);assert.equal(b.maxWidth,720);
    assert.deepEqual(windowBounds(screen,{x:3000,y:0,height:680}),b);
    assert.equal(windowBounds(screen,{x:-640,y:30,height:680},[screen,{...screen,x:-1920}]).x,-640);
  }
});
