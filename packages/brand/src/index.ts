/**
 * Source unique de la marque UNIRA.
 * Les tracés sont copiés à l'identique de docs/product/unira_planche_de_branding_officielle.html.
 * Ne pas les redessiner : test/brand.test.ts les compare à la planche.
 */
export const colors = {
  obsidian: '#111318',
  ivory: '#F4F2ED',
  indigo: '#8582E9',
  silver: '#A8AAB5',
} as const;

export const SLOGAN = 'Everything, intelligently connected.';

/** Quatre lames du Noyau Optique, viewBox 0 0 120 120. La lame 2 porte l'accent. */
export const symbolPaths = [
  'M18 18H66L52 48H18V18Z',
  'M72 18H102V66L72 52V18Z',
  'M102 72V102H54L68 72H102Z',
  'M48 102H18V54L48 68V102Z',
] as const;
export const ACCENT_BLADE = 1;

/** Lettres U N I R A, viewBox 0 0 360 56, trait 6.5. */
export const wordmarkPaths = [
  'M16 11V33.5C16 40.9558 22.0442 47 29.5 47H33.5C40.9558 47 47 40.9558 47 33.5V11',
  'M84 47V11L117 47V11',
  'M162 11V47',
  'M206 47V11H225.5C232.956 11 239 16.5964 239 23.5C239 30.4036 232.956 35 225.5 35H206M224 35L241 47',
  'M276 47L295.5 11L315 47M283.5 35H307.5',
] as const;
export const WORDMARK_STROKE = 6.5;

/** Compositions officielles : position et échelle de chaque élément. */
// La planche donne une largeur de 210, qui coupe le A final (il s'étend jusqu'à 236). Seul le cadre est élargi.
export const layouts = {
  horizontal: { width: 240, height: 52, symbol: { x: 4, y: 2, scale: 0.4 }, wordmark: { x: 58, y: 12, scale: 0.56 } },
  vertical: { width: 180, height: 96, symbol: { x: 66, y: 6, scale: 0.4 }, wordmark: { x: 22, y: 58, scale: 0.38 } },
} as const;
export type LogoLayout = keyof typeof layouts;

type Place = { x: number; y: number; scale: number };
const place = (p: Place) => `translate(${p.x}, ${p.y}) scale(${p.scale})`;

const symbolInner = (fill: string, accent: string) =>
  symbolPaths.map((d, i) => `<path d="${d}" fill="${i === ACCENT_BLADE ? accent : fill}"/>`).join('');
const wordmarkInner = (color: string) =>
  wordmarkPaths
    .map((d) => `<path d="${d}" stroke="${color}" stroke-width="${WORDMARK_STROKE}" stroke-linecap="square" stroke-linejoin="miter"/>`)
    .join('');
const svg = (w: number, h: number, label: string, inner: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" fill="none" role="img" aria-label="${label}">${inner}</svg>`;

export function symbolSvg(fill: string = colors.obsidian, accent: string = colors.indigo) {
  return svg(120, 120, 'Symbole UNIRA', symbolInner(fill, accent));
}

export function logoSvg(layout: LogoLayout, color: string = colors.obsidian, accent: string = colors.indigo) {
  const l = layouts[layout];
  return svg(
    l.width,
    l.height,
    'UNIRA',
    `<g transform="${place(l.symbol)}">${symbolInner(color, accent)}</g><g transform="${place(l.wordmark)}">${wordmarkInner(color)}</g>`,
  );
}

export function appIconSvg(bg: string = colors.obsidian, fg: string = colors.ivory, accent: string = colors.indigo) {
  return svg(
    120,
    120,
    "Icône d'application UNIRA",
    `<rect x="4" y="4" width="112" height="112" rx="28" fill="${bg}"/><g transform="translate(24, 24) scale(0.6)">${symbolInner(fg, accent)}</g>`,
  );
}

/** Les stores appliquent leur propre masque : fond plein, même proportion de symbole. */
export function storeIconSvg(opts: { bg?: string; fg?: string; accent?: string; scale?: number } = {}) {
  const { bg, fg = colors.ivory, accent = colors.indigo, scale = 0.64 } = opts;
  const o = 60 * (1 - scale);
  return svg(
    120,
    120,
    "Icône d'application UNIRA",
    `${bg ? `<rect width="120" height="120" fill="${bg}"/>` : ''}<g transform="translate(${o}, ${o}) scale(${scale})">${symbolInner(fg, accent)}</g>`,
  );
}

/** Les dix variantes officielles. */
export const variants = {
  '01-principal': () => logoSvg('horizontal'),
  '02-symbole': () => symbolSvg(),
  '03-horizontal': () => logoSvg('horizontal'),
  '04-vertical': () => logoSvg('vertical'),
  '05-mono-noir': () => logoSvg('horizontal', '#000000', '#000000'),
  '06-mono-blanc': () => logoSvg('horizontal', '#FFFFFF', '#FFFFFF'),
  '07-fond-clair': () => logoSvg('horizontal', colors.obsidian),
  '08-fond-sombre': () => logoSvg('horizontal', colors.ivory),
  '09-icone-app': () => appIconSvg(),
  '10-favicon': () => symbolSvg(),
} as const;

/** Thèmes d'interface dérivés de la palette. Les couleurs d'état servent uniquement à signaler un état. */
export const themes = {
  light: {
    canvas: '#F4F2ED', surface: '#FFFFFF', raised: '#FBFAF7', hover: '#ECE9E2',
    text: '#111318', muted: '#5A5C66', faint: '#6C6E78', line: '#DEDCD6', lineStrong: '#A8AAB5',
    accent: '#8582E9', accentText: '#524EBF', accentSoft: '#E9E8F8', inverse: '#111318', inverseText: '#F4F2ED',
    danger: '#A8322D', success: '#22704A', warning: '#8A5A00',
  },
  dark: {
    canvas: '#111318', surface: '#171A21', raised: '#1C1F27', hover: '#232731',
    text: '#F4F2ED', muted: '#A8AAB5', faint: '#8E909C', line: '#2A2D36', lineStrong: '#4A4D59',
    accent: '#8582E9', accentText: '#A9A7F2', accentSoft: '#25263F', inverse: '#F4F2ED', inverseText: '#111318',
    danger: '#F0918B', success: '#7CCBA1', warning: '#E2B765',
  },
} as const;
export type ThemeTokens = { [K in keyof (typeof themes)['light']]: string };
