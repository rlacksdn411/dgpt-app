import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests',
  testMatch: '*.spec.ts',
  timeout: 15000,
  use: {
    baseURL: 'http://127.0.0.1:4888',
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    // The app follows the phone's language; these tests read the Korean screen.
    locale: 'ko-KR',
  },
  webServer: {
    command: 'npx vite preview --host 127.0.0.1 --port 4888 --strictPort',
    url: 'http://127.0.0.1:4888',
    reuseExistingServer: false,
  },
})
