// Wide reading (next/src/wide.tsx): one token, --read-w, widened on a large screen with a pointer only, where its sign shows.
import fs from 'node:fs'
import path from 'node:path'
import { expect, it } from 'vitest'

it('widens the column and shows its sign only on a large screen with a pointer', () => {
  const css = fs.readFileSync(path.resolve(import.meta.dirname, '../next/src/next.css'), 'utf8')
  const big = css.slice(css.indexOf('@media (min-width: 1100px) and (pointer: fine) {'))
  expect(css).toMatch(/:is\(\.nx-rail, \.session-header-controls\) \.nx-wide-btn\.nx-wide-btn \{ display: none; \}/)
  expect(big).toMatch(/:root\[data-wide\] \{ --read-w: /)
  expect(big).toMatch(/\.nx-wide-btn\.nx-wide-btn \{ display: inline-grid/)
})
