import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4187'

export default defineConfig({
  testDir: './scripts/browser',
  testMatch: 'guest-*.spec.js',
  outputDir: '.browser-tests',
  use: {
    baseURL,
    channel: process.env.TIDYLINE_BROWSER_CHANNEL || 'chromium',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run build && npm run preview -- --host 127.0.0.1 --port 4187 --strictPort',
    url: baseURL,
    env: {
      VITE_SUPABASE_URL: '',
      VITE_SUPABASE_PUBLISHABLE_KEY: '',
      VITE_SUPABASE_ANON_KEY: '',
      VITE_WEB_PUSH_PUBLIC_KEY: '',
    },
  },
})
