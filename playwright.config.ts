import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'e2e', timeout: 25_000, workers: 3, fullyParallel: true,
  use: { actionTimeout: 4000, baseURL: 'http://localhost:4173', viewport: { width: 384, height: 780 }, hasTouch: true, isMobile: true, colorScheme: 'dark', launchOptions: { executablePath: process.env.CHROMIUM || undefined } },
  webServer: { command: 'npx vite preview --port 4173 --strictPort', port: 4173, reuseExistingServer: true },
})
