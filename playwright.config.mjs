import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  use: { browserName: 'chromium', trace: 'retain-on-failure' },
});
