import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import { colors, layouts, symbolPaths, themes, variants, wordmarkPaths } from '../src/index';

const board = readFileSync(resolve(import.meta.dirname, '../../../docs/product/unira_planche_de_branding_officielle.html'), 'utf8');

test('chaque tracé et chaque couleur vient de la planche officielle', () => {
  for (const d of [...symbolPaths, ...wordmarkPaths]) expect(board).toContain(`d="${d}"`);
  for (const c of Object.values(colors)) expect(board).toContain(c);
  for (const l of Object.values(layouts)) {
    // Le cadre contient tout le mot : la lettre A finit à x = 315, plus la moitié du trait.
    expect(l.wordmark.x + 319 * l.wordmark.scale).toBeLessThanOrEqual(l.width);
    for (const p of [l.symbol, l.wordmark]) expect(board).toContain(`translate(${p.x}, ${p.y}) scale(${p.scale})`);
  }
  expect(Object.keys(variants)).toHaveLength(10);
});

const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x! + 0.05) / (y! + 0.05);
};

test('les textes respectent le contraste WCAG AA dans les deux thèmes', () => {
  for (const t of Object.values(themes))
    for (const fg of [t.text, t.muted, t.faint, t.accentText, t.danger, t.success, t.warning])
      for (const bg of [t.canvas, t.surface]) expect(contrast(fg, bg), `${fg} sur ${bg}`).toBeGreaterThanOrEqual(4.5);
});
