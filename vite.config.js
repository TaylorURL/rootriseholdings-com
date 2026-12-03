import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { routeDocuments } from './scripts/routeDocuments.js'

// In production, api/calendar and api/market serve these two paths, because neither upstream
// sends CORS headers. Dev and preview have no functions, so this proxy calls the upstreams
// directly, with a browser user-agent because the market feed refuses requests without one.
const proxy = {
  '/data/calendar': {
    target: 'https://nfs.faireconomy.media',
    changeOrigin: true,
    rewrite: () => '/ff_calendar_thisweek.json',
  },
  '/data/market': {
    target: 'https://query1.finance.yahoo.com',
    changeOrigin: true,
    headers: { 'User-Agent': 'Mozilla/5.0' },
    rewrite: (path) => path.replace(/^\/data\/market/, '/v8/finance/chart'),
  },
}

export default defineConfig(({ isSsrBuild }) => ({
  plugins: [react(), routeDocuments()],
  preview: { proxy },
  server: { proxy },
  build: {
    rollupOptions: {
      // Only the client bundle is split into chunks; the server build runs once and reads
      // its dependencies from node_modules.
      output: isSsrBuild
        ? {}
        : {
            // clsx and tailwind-merge are named here because the chart library uses them too.
            // Otherwise they land in the chart chunk and the first screen must load the whole
            // chart library before it can paint.
            manualChunks: {
              charts: ['recharts'],
              vendor: [
                'react',
                'react-dom',
                'react-router-dom',
                'framer-motion',
                'motion-dom',
                'motion-utils',
                'tslib',
                'clsx',
                'tailwind-merge',
              ],
            },
          },
    },
  },
}))
