/**
 * The page built for a standalone copy (tools/export-html.mjs runs this): one script, one stylesheet, fonts inside them,
 * the tile worker as a plain script, and the pack of tiles installed before the page starts.
 */
import { mergeConfig, type Plugin } from 'vite';
import base from './vite.config.ts';

const standalone: Plugin = {
  name: 'standalone',
  transformIndexHtml: {
    order: 'pre',
    handler: (html) => html
      .replace('<html ', '<html data-standalone ')
      .replace('/src/main.ts', '/src/standalone/entry.ts')
      .replace(/<link rel="preload"[^>]*>\n?/, '')
      // no server: nothing arrives for the activity list
      .replace('</style>', 'html[data-standalone] .feedbox{display:none}\n</style>'),
  },
};
export default mergeConfig(base, {
  build: { assetsInlineLimit: 1e9, cssCodeSplit: false, modulePreload: false, rolldownOptions: { output: { codeSplitting: false } } },
  worker: { format: 'iife' },
  plugins: [standalone],
});
