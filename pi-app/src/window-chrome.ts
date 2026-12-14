import type { BrowserWindowConstructorOptions, TitleBarOverlayOptions } from 'electron';

export type WindowTheme = 'dark' | 'light';

/** Keep this in sync with the renderer's title-bar safe area. */
export const WINDOW_TITLEBAR_HEIGHT = 40;

const palette = {
  dark: { color: '#0f1013', symbolColor: '#edece8' },
  light: { color: '#f6f5f2', symbolColor: '#18181b' },
} satisfies Record<WindowTheme, TitleBarOverlayOptions>;

export function titleBarOverlay(theme: WindowTheme): TitleBarOverlayOptions {
  return { ...palette[theme], height: WINDOW_TITLEBAR_HEIGHT };
}

type Area = { x: number; y: number; width: number; height: number };
export type SavedBounds = Pick<Area, 'x' | 'y' | 'height'>;

/** Keep the title strip reachable even after a monitor is disconnected. */
export function windowBounds(primary: Area, saved?: SavedBounds, screens: Area[] = [primary]) {
  const target =
    saved && [saved.x, saved.y, saved.height].every(Number.isSafeInteger)
      ? screens.find(s => saved.x >= s.x && saved.x < s.x + s.width && saved.y >= s.y && saved.y < s.y + s.height)
      : undefined;
  const area = target ?? primary;
  const width = Math.min(480, area.width);
  const height = Math.min(area.height, target && saved ? Math.max(640, saved.height) : 840);
  const x =
    target && saved ? Math.min(saved.x, area.x + area.width - width) : Math.round(area.x + (area.width - width) / 2);
  const y =
    target && saved
      ? Math.min(saved.y, area.y + area.height - height)
      : Math.round(area.y + (area.height - height) / 2);
  return {
    width,
    height,
    x,
    y,
    minWidth: Math.min(400, width),
    minHeight: Math.min(640, height),
    maxWidth: 720,
    maximizable: false,
  };
}

/** Hide only the native title strip; retain native controls, resize and snap. */
export function windowChromeOptions(
  theme: WindowTheme,
  platform: NodeJS.Platform = process.platform
): Pick<
  BrowserWindowConstructorOptions,
  'titleBarStyle' | 'titleBarOverlay' | 'backgroundColor' | 'frame' | 'resizable'
> {
  return {
    titleBarStyle: 'hidden',
    ...(platform !== 'darwin' ? { titleBarOverlay: titleBarOverlay(theme) } : {}),
    backgroundColor: palette[theme].color,
    frame: true,
    resizable: true,
  };
}

/** This IPC accepts a fixed theme name, never renderer-supplied window options. */
export function parseWindowTheme(params: unknown): WindowTheme {
  if (!params || typeof params !== 'object' || Array.isArray(params)) throw new Error('INVALID_WINDOW_THEME');
  const record = params as Record<string, unknown>;
  if (
    Object.keys(record).length !== 1 ||
    !Object.hasOwn(record, 'theme') ||
    (record.theme !== 'dark' && record.theme !== 'light')
  )
    throw new Error('INVALID_WINDOW_THEME');
  return record.theme;
}
