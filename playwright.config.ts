import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  // Las demás specs tienen su propio config (checkout, impresión, caja) y no corren en modo mock.
  testMatch: 'workflows.spec.ts',
  fullyParallel: false,
  use: { baseURL: 'http://127.0.0.1:4173', viewport: { width: 1366, height: 768 }, trace: 'retain-on-failure' },
  // Construye en modo mock en su propia carpeta: no depende de lo que haya en dist ni lo pisa.
  webServer: {
    command: 'npx vite build --outDir dist-e2e.local && npx vite preview --outDir dist-e2e.local --host 127.0.0.1 --port 4173 --strictPort',
    env: { VITE_POS_MODE: 'mock' },
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: false,
    timeout: 180_000,
  },
})
