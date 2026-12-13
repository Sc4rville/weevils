// weevils next: a separate front-end, built on its own (never part of the main app's build or dist/).
// It talks to the same weevilsd API (/api) from its own address, so it shares no UI code it could break.
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// build.json names the commit this build was made from, like the classic app's: what this install serves can be checked
// against a commit (server/landed.ts, `weevils landed`).
const buildStamp = (): Plugin => ({
  name: 'weevils-next-build-stamp',
  apply: 'build',
  generateBundle() {
    try {
      const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: import.meta.dirname, encoding: 'utf8' }).trim()
      this.emitFile({ type: 'asset', fileName: 'build.json', source: JSON.stringify({ commit, at: Date.now() }) })
    } catch { /* A source archive can be built without Git. */ }
  },
})

export default defineConfig({
  root: import.meta.dirname,
  base: '/',
  plugins: [react(), buildStamp()],
  publicDir: path.join(import.meta.dirname, '..', 'public'),
  build: { outDir: path.join(import.meta.dirname, 'dist'), emptyOutDir: true, sourcemap: false, target: 'es2022' },
  server: { host: '127.0.0.1', port: 4183, strictPort: true, proxy: { '/api': { target: 'http://127.0.0.1:4179', ws: true } } },
})
