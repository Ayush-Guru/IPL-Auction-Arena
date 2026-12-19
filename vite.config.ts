import { defineConfig } from 'vite';

declare const process: { env: Record<string, string | undefined> };
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // The cloud preview host changes per session; it comes in as PREVIEW_HOST.
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: ['.e2b.app', ...(process.env.PREVIEW_HOST ?? '').split(',').filter(Boolean)],
  },
});
