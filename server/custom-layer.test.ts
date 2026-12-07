// The person's own layer (server/custom-layer.ts): only CSS that stays here is served, a theme of their own is scoped to
// its own id, a file that breaks a rule is left out with its reason, and the rev moves when what is served moves.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CustomLayer, MAX_THEMES, notScoped, readLayer, themeColor, themeName, unsafe } from './custom-layer.ts'
import { LAYER_MAX_BYTES, isOwnTheme } from '../shared/own-layer.ts'

let dir: string
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-custom-')) })
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

const put = (rel: string, css: string) => {
  fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true })
  fs.writeFileSync(path.join(dir, rel), css)
}
const SUNSET = `/* name: Sunset */
:root[data-theme='my-sunset'] { --agent: #ff8a3d; --ink: #1a0f08; }
[data-theme='my-sunset'] .band, [data-theme="my-sunset"] h2 { letter-spacing: 0.01em; }
@media (prefers-color-scheme: dark) { [data-theme=my-sunset] .band { --ink: #fff; } }
`

describe('a theme of the person\'s own', () => {
  it('is named my-<name>, never like one of weevils\' own', () => {
    expect(isOwnTheme('my-sunset')).toBe(true)
    expect(isOwnTheme('dark')).toBe(false)
    expect(isOwnTheme('my-')).toBe(false)
    expect(isOwnTheme('my-Sunset')).toBe(false)
    expect(isOwnTheme('my-' + 'a'.repeat(22))).toBe(false)
  })
  it('scoped rules only, at-rules that hold scoped rules, fonts and keyframes', () => {
    expect(notScoped(SUNSET, 'my-sunset')).toBeNull()
    expect(notScoped("@font-face { font-family: X; src: url(data:font/woff2;base64,AAAA) } @keyframes spin { to { rotate: 1turn } }", 'my-x')).toBeNull()
  })
  it('a rule outside its own id is refused, with the rule named', () => {
    expect(notScoped("[data-theme='my-sunset'] .a, body { color: red }", 'my-sunset')).toMatch(/« body »/)
    expect(notScoped(":root[data-theme='dark'] { --ink: red }", 'my-sunset')).toMatch(/outside/)
    expect(notScoped("[data-theme='my-sunsetx'] { }", 'my-sunset')).toMatch(/outside/)
    expect(notScoped("@media screen { body { color: red } }", 'my-sunset')).toMatch(/« body »/)
    expect(notScoped("@layer x { }", 'my-sunset')).toMatch(/@layer/)
  })
  it('a sheet that does not read as CSS is refused', () => {
    expect(notScoped("[data-theme='my-x'] { color: red", 'my-x')).toMatch(/never closed/)
    expect(notScoped("[data-theme='my-x'] { } }", 'my-x')).toMatch(/closing brace/)
  })
  it('a brace in a string or a comment is not a block', () => {
    expect(notScoped("/* } */ [data-theme='my-x'] .q::before { content: '}' }", 'my-x')).toBeNull()
  })
  it('its name from a first comment, else from its id; its colour from --agent', () => {
    expect(themeName(SUNSET, 'my-sunset')).toBe('Sunset')
    expect(themeName(':root{}', 'my-deep-sea')).toBe('deep sea')
    expect(themeColor(SUNSET)).toBe('#ff8a3d')
    expect(themeColor(':root[data-theme="my-x"] { --agent: var(--p1) }')).toBeUndefined()
  })
})

describe('only CSS that stays here', () => {
  it('no @import, nothing that runs, no escapes outside strings', () => {
    expect(unsafe("@import url('https://evil.example/x.css');")).toMatch(/@import/)
    expect(unsafe('a { width: expression(alert(1)) }')).toMatch(/runs code/)
    expect(unsafe('a { background: url(javascript:alert(1)) }')).toMatch(/runs code/)
    expect(unsafe('a { b\\61 ckground: url(https://x) }')).toMatch(/escapes/)
    expect(unsafe("a::before { content: '\\201C' }")).toBeNull()
  })
  it('url() only for a data: image or font', () => {
    expect(unsafe('a { background: url(https://tracker.example/p.png) }')).toMatch(/elsewhere/)
    expect(unsafe('a { background: url("/api/files/x") }')).toMatch(/elsewhere/)
    expect(unsafe('a { background: url(data:image/svg+xml;base64,PHN2Zz4=) }')).toMatch(/elsewhere/)
    expect(unsafe('a { background: url(data:image/png;base64,iVBORw0KGgo=) }')).toBeNull()
    expect(unsafe("a { background: url( 'data:image/webp;base64,UklGR' ) }")).toBeNull()
    expect(unsafe('a { background: image-set("x.png" 1x) }')).toMatch(/image-set/)
  })
})

describe('the layer on disk', () => {
  it('empty: no rev, nothing served', () => {
    const r = readLayer(dir)
    expect(r.manifest).toEqual({ rev: '', themes: [], style: false, skipped: [] })
  })
  it('serves what passed, says why the rest was left out', () => {
    put('themes/my-sunset.css', SUNSET)
    put('themes/dark.css', ":root[data-theme='dark'] { --ink: red }")
    put('themes/my-leak.css', "[data-theme='my-leak'] { background: url(https://x.example/a.png) }")
    put('themes/my-wide.css', "[data-theme='my-wide'] .a {} body { display: none }")
    put('themes/notes.txt', 'not a sheet')
    put('style.css', '.band { border-radius: 12px }')
    const { manifest, files } = readLayer(dir)
    expect(manifest.themes).toEqual([{ id: 'my-sunset', name: 'Sunset', color: '#ff8a3d' }])
    expect(manifest.style).toBe(true)
    expect(manifest.rev).toMatch(/^[0-9a-f]{16}$/)
    expect(Object.fromEntries(manifest.skipped.map((s) => [s.file, s.why]))).toEqual({
      'themes/dark.css': expect.stringMatching(/my-<name>/),
      'themes/my-leak.css': expect.stringMatching(/elsewhere/),
      'themes/my-wide.css': expect.stringMatching(/« body »/),
    })
    expect([...files.keys()].sort()).toEqual(['style.css', 'themes/my-sunset.css'])
  })
  it('a file over the cap is left out', () => {
    put('style.css', `.a{}${' '.repeat(LAYER_MAX_BYTES)}`)
    expect(readLayer(dir).manifest.skipped).toEqual([{ file: 'style.css', why: expect.stringMatching(/over 64 KB/) }])
  })
  it('a link is not a plain file (never follows it out of the folder)', () => {
    const outside = path.join(dir, '..', `${path.basename(dir)}-outside.css`)
    fs.writeFileSync(outside, '.a{}')
    fs.symlinkSync(outside, path.join(dir, 'style.css'))
    expect(readLayer(dir).manifest.skipped).toEqual([{ file: 'style.css', why: 'not a plain file' }])
    fs.rmSync(outside)
  })
  it(`no more than ${MAX_THEMES} themes`, () => {
    for (let i = 0; i <= MAX_THEMES; i++) put(`themes/my-t${String(i).padStart(2, '0')}.css`, `[data-theme='my-t${String(i).padStart(2, '0')}'] {}`)
    const m = readLayer(dir).manifest
    expect(m.themes).toHaveLength(MAX_THEMES)
    expect(m.skipped).toHaveLength(1)
  })
})

describe('CustomLayer', () => {
  it('reads again when a file changes, and the rev follows', async () => {
    const layer = new CustomLayer(dir)
    expect(layer.config()).toBeUndefined()
    put('style.css', '.a { color: blue }')
    const first = layer.config()!.rev
    expect(layer.file('style.css')).toBe('.a { color: blue }')
    expect(layer.file('themes/my-x.css')).toBeNull()
    put('style.css', '.a { color: green; }')
    // A later date or another size: read again.
    fs.utimesSync(path.join(dir, 'style.css'), new Date(), new Date(Date.now() + 2000))
    expect(layer.config()!.rev).not.toBe(first)
  })
  it('a snapshot only reads; the API makes the folder with its README, private', () => {
    const where = path.join(dir, 'nested', 'custom')
    const layer = new CustomLayer(where)
    layer.config()
    expect(fs.existsSync(where)).toBe(false)
    layer.manifest(true)
    expect(fs.statSync(where).mode & 0o777).toBe(0o700)
    expect(fs.readFileSync(path.join(where, 'README.md'), 'utf8')).toMatch(/my-<name>/)
    expect(fs.existsSync(path.join(where, 'themes'))).toBe(true)
  })
  it('every theme of the person\'s own in one sheet, for a made page', () => {
    const layer = new CustomLayer(dir)
    put('themes/my-sunset.css', SUNSET)
    put('style.css', '.a {}')
    expect(layer.themesCss()).toContain("data-theme='my-sunset'")
    expect(layer.themesCss()).not.toContain('.a {}')
  })
})
