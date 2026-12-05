import { defineConfig } from '@playwright/test'
import guestConfig from './playwright.config.js'

export default defineConfig({
  ...guestConfig,
  testMatch: 'account-*.spec.js',
  use: { ...guestConfig.use, serviceWorkers: 'block' },
  webServer: {
    ...guestConfig.webServer,
    env: {
      ...guestConfig.webServer.env,
      VITE_SUPABASE_URL: 'https://account-test.invalid',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_browser_test',
    },
  },
})
