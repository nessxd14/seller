import { execSync } from 'node:child_process'
import { configDefaults, defineConfig, type Plugin } from 'vitest/config'
import react from '@vitejs/plugin-react'

/**
 * Versión del build para el aviso «Hay una versión nueva del Seller»: SHA corto de git
 * (en Vercel, VERCEL_GIT_COMMIT_SHA) y, si no hay git, una marca de tiempo.
 */
const resolverVersionApp = (): string => {
  const deVercel = process.env.VERCEL_GIT_COMMIT_SHA?.trim()
  if (deVercel) return deVercel.slice(0, 7)
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
  } catch {
    return `t${Date.now()}`
  }
}

const APP_VERSION = resolverVersionApp()

/** Escribe dist/version.json con la misma versión que queda dentro del bundle. */
const versionJson = (version: string): Plugin => ({
  name: 'seller-version-json',
  apply: 'build',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'version.json', source: `${JSON.stringify({ version })}\n` })
  },
})

export default defineConfig({
  plugins: [react(), versionJson(APP_VERSION)],
  define: { __APP_VERSION__: JSON.stringify(APP_VERSION) },
  test: {
    exclude: [...configDefaults.exclude, '**/*.local/**'],
    // Las pruebas nunca deben alcanzar el Supabase de producción.
    env: { VITE_SUPABASE_URL: 'http://127.0.0.1:54321', VITE_SUPABASE_ANON_KEY: 'test-anon-key' },
    setupFiles: ['./src/test/sinProduccion.ts'],
  },
})
