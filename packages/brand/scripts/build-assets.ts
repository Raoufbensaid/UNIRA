/** Génère tokens.css et tous les fichiers de marque (web et mobile) depuis src/index.ts. */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { colors, storeIconSvg, symbolSvg, themes, variants } from '../src/index';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const web = resolve(root, 'apps/web/public/brand');
const app = resolve(root, 'apps/web/src/app');
const mobile = resolve(root, 'apps/mobile/assets/brand');
for (const d of [web, app, mobile]) await mkdir(d, { recursive: true });

const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const vars = (t: object) => Object.entries(t).map(([k, v]) => `  --u-${kebab(k)}: ${v};`).join('\n');
await writeFile(
  resolve(root, 'packages/brand/src/tokens.css'),
  `/* Généré par scripts/build-assets.ts : modifier src/index.ts. */\n:root {\n  color-scheme: light;\n${vars(themes.light)}\n}\n[data-theme='dark'] {\n  color-scheme: dark;\n${vars(themes.dark)}\n}\n`,
);

for (const [name, render] of Object.entries(variants)) {
  await writeFile(resolve(web, `${name}.svg`), render());
  await writeFile(resolve(mobile, `${name}.svg`), render());
}
const png = (markup: string, size: number, out: string) =>
  sharp(Buffer.from(markup), { density: 72 * Math.ceil(size / 120) }).resize(size, size).png().toFile(out);

// Favicon qui suit le thème du navigateur.
await writeFile(
  resolve(app, 'icon.svg'),
  symbolSvg('currentColor').replace('<path', `<style>svg{color:${colors.obsidian}}@media(prefers-color-scheme:dark){svg{color:${colors.ivory}}}</style><path`),
);
await png(storeIconSvg({ bg: colors.obsidian }), 180, resolve(app, 'apple-icon.png'));
await png(storeIconSvg({ bg: colors.obsidian }), 1024, resolve(mobile, 'icon.png'));
// Zone sûre Android : le symbole tient dans les 66 % centraux.
await png(storeIconSvg({ scale: 0.5 }), 1024, resolve(mobile, 'adaptive-foreground.png'));
await png(storeIconSvg({ scale: 0.5, fg: '#FFFFFF', accent: '#FFFFFF' }), 1024, resolve(mobile, 'adaptive-monochrome.png'));
await png(storeIconSvg({ scale: 1 }), 512, resolve(mobile, 'splash.png'));
await png(storeIconSvg({ scale: 1, fg: '#FFFFFF', accent: '#FFFFFF' }), 96, resolve(mobile, 'notification.png'));
await png(symbolSvg(), 48, resolve(mobile, 'favicon.png'));
console.log('Assets de marque générés.');
