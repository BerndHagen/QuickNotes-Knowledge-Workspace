import { defineConfig } from '@playwright/test'

// Drives the real Electron application. Run `npm run desktop:build` first.
// Every test uses a throwaway profile and a hidden window, so a run never
// touches the user's installed QuickNotes or their screen.
export default defineConfig({
  testDir: './e2e-desktop',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
})
