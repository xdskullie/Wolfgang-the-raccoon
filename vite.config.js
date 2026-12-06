import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

const embed = process.env.VITE_EMBED_MODEL === '1';
const here = (p) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  // Relative base so the built site works from any sub-path.
  base: './',
  assetsInclude: ['**/*.glb'],
  resolve: {
    alias: {
      // The hosted preview bundles the model into the JS; the real site doesn't.
      'embedded-model': here(embed ? './src/embed/withModel.js' : './src/embed/noModel.js'),
    },
  },
  build: {
    target: 'es2022',
    // Preview build only: inline the .glb (and fonts) as data URLs.
    ...(embed ? { assetsInlineLimit: () => true } : {}),
  },
});
