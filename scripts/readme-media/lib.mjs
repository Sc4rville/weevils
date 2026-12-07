// Shared by the README media scripts: where things are, and playwright.
import path from 'node:path'
export const ROOT = path.resolve(import.meta.dirname, '..', '..')
export const WORK = process.env.WORK || path.join(ROOT, '.readme-media')
export const PORT = Number(process.env.PORT || 4466)
import os from 'node:os'
import { createRequire } from 'node:module'
/** playwright-core: weevils' own copy (the one `weevils capture` installs), else this checkout's. */
export function playwright() {
  for (const dir of [path.join(os.homedir(), '.local', 'share', 'weevils', 'capture'), ROOT]) {
    try { return createRequire(path.join(dir, 'x.js'))('playwright-core') } catch { /* next */ }
  }
  throw new Error('playwright-core is missing: run `weevils capture` once, or npm i -D playwright-core')
}
