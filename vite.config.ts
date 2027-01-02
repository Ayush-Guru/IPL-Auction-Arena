import { defineConfig, type Plugin } from 'vite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

declare const process: { env: Record<string, string | undefined> };
import react from '@vitejs/plugin-react';

// Build a versioned offline cache from actual output and bundled public assets.
function offlineWorker(): Plugin {
  return {
    name: 'offline-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      const files = (dir: string): string[] => readdirSync(join('public', dir), { withFileTypes: true }).flatMap((entry) => {
        const name = join(dir, entry.name);
        return entry.isDirectory() ? files(name) : [`/${name.replace(/\\/g, '/')}`];
      });
      // Precache the app shell only. Player cards, team art and audio (~70 MB)
      // are cached on demand by the worker, so install stays small and instant.
      const assets = [...new Set([
        '/index.html',
        ...Object.keys(bundle).map((name) => `/${name}`),
        '/manifest.webmanifest',
        ...files('icons'),
        ...files('fonts'),
      ])];
      const template = readFileSync('src/service-worker.js', 'utf8');
      const source = template.replace('__BUILD_ID__', JSON.stringify(Date.now().toString(36))).replace('__PRECACHE__', JSON.stringify(assets));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig({
  plugins: [react(), offlineWorker()],
  // The cloud preview host changes per session; it comes in as PREVIEW_HOST.
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: ['.e2b.app', ...(process.env.PREVIEW_HOST ?? '').split(',').filter(Boolean)],
  },
});
