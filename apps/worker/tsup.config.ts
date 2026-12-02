import { defineConfig } from 'tsup';

// Les paquets @unira/* sont livrés en TypeScript : ils sont compilés dans l'application.
export default defineConfig({ entry: ['src/main.ts'], format: 'esm', target: 'node24', clean: true, noExternal: [/^@unira\//], banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" } });
