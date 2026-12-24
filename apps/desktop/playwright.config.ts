import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  timeout: 120_000,
  use: {
    baseURL: 'http://localhost:1420',
    viewport: { width: 1440, height: 900 },
    locale: 'de-DE',
    colorScheme: 'light',
    // The day then waits for the user, so the tests decide when time passes.
    reducedMotion: 'reduce',
    // Software rendering, so the tests also run without a graphics card.
    launchOptions: {
      executablePath: process.env.KAIWERK_CHROMIUM,
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    },
  },
  webServer: { command: 'npm run dev', url: 'http://localhost:1420', reuseExistingServer: true },
});
