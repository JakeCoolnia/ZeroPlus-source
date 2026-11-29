/**
 * Themes: dark (default), light, OLED black, or follow Windows. The accent colour is worked out
 * here rather than in CSS so any colour (including a custom one) stays readable: on light
 * backgrounds it's darkened until it has enough contrast, and button text switches between
 * near-black and white, whichever reads better.
 */
import { bridge } from './api';

export type ThemePref = 'dark' | 'light' | 'oled' | 'system';
export type Theme = 'dark' | 'light' | 'oled';

export const ACCENT_PRESETS: { id: string; color: string; label: string }[] = [
  { id: 'blue', color: '#3d9bff', label: 'Zero+ blue' },
  { id: 'violet', color: '#a78bfa', label: 'Violet' },
  { id: 'teal', color: '#2dd4bf', label: 'Teal' },
  { id: 'green', color: '#4ade80', label: 'Green' },
  { id: 'amber', color: '#fbbf24', label: 'Amber' },
  { id: 'rose', color: '#fb7185', label: 'Rose' },
];

const DARK_INK = '#0b0d14';
const SURFACE: Record<Theme, string> = { dark: '#090b10', oled: '#000000', light: '#ffffff' };
/** Title bar colours (behind the window buttons) per theme. */
const TITLEBAR: Record<Theme, { color: string; symbol: string }> = {
  dark: { color: '#090b10', symbol: '#aab2c5' },
  oled: { color: '#000000', symbol: '#aab2c5' },
  light: { color: '#f3f5f9', symbol: '#3a4357' },
};

type RGB = [number, number, number];
const toRgb = (hex: string): RGB => {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.padEnd(6, '0');
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) || 0) as RGB;
};
const toHex = (rgb: RGB) => `#${rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const luminance = ([r, g, b]: RGB) => {
  const ch = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
};
export const contrast = (a: string | RGB, b: string | RGB) => {
  const la = luminance(typeof a === 'string' ? toRgb(a) : a), lb = luminance(typeof b === 'string' ? toRgb(b) : b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};
export const isHex = (s: string) => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(s.trim());

/** The accent colours for a theme: the accent itself, its lighter partner, and button text. */
export function accentVars(base: string, theme: Theme) {
  let accent = toRgb(isHex(base) ? base : ACCENT_PRESETS[0].color);
  const surface = toRgb(SURFACE[theme]);
  if (theme === 'light') {
    // Darken until text and icons in the accent colour read well on white (4.5:1).
    for (let i = 0; i < 20 && contrast(accent, surface) < 4.5; i++) accent = mix(accent, [0, 0, 0], 0.08);
  } else {
    // Lighten very dark picks so they still show up on dark surfaces (3:1).
    for (let i = 0; i < 20 && contrast(accent, surface) < 3; i++) accent = mix(accent, [255, 255, 255], 0.08);
  }
  const accent2 = mix(accent, theme === 'light' ? [0, 0, 0] : [255, 255, 255], theme === 'light' ? 0.18 : 0.35);
  const ink = contrast(accent, '#ffffff') >= contrast(accent, DARK_INK) ? '#ffffff' : DARK_INK;
  return { accent: toHex(accent), accent2: toHex(accent2), ink };
}

const systemDark = () => (typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)').matches : true);
export const resolveTheme = (pref: ThemePref | undefined): Theme =>
  pref === 'light' || pref === 'oled' ? pref : pref === 'system' ? (systemDark() ? 'dark' : 'light') : 'dark';

/** The accent colour for the saved preference: a preset id, or a custom #hex. */
export function accentBase(accent: string | undefined, custom: string | undefined) {
  if (accent === 'custom' && custom && isHex(custom)) return custom;
  return ACCENT_PRESETS.find((p) => p.id === accent)?.color ?? ACCENT_PRESETS[0].color;
}

/** Applies a theme and accent to the page and the window's title bar. */
export function applyTheme(pref: ThemePref | undefined, accent: string | undefined, custom: string | undefined) {
  const theme = resolveTheme(pref);
  const root = document.documentElement;
  root.dataset.theme = theme;
  const v = accentVars(accentBase(accent, custom), theme);
  root.style.setProperty('--accent', v.accent);
  root.style.setProperty('--accent-2', v.accent2);
  root.style.setProperty('--accent-ink', v.ink);
  bridge?.app.setTitleBar?.(TITLEBAR[theme].color, TITLEBAR[theme].symbol).catch(() => {});
  return theme;
}

/** Calls back when Windows switches between light and dark. */
export function onSystemThemeChange(cb: () => void) {
  if (typeof matchMedia !== 'function') return () => {};
  const mq = matchMedia('(prefers-color-scheme: dark)');
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
}
