import fs from 'node:fs'
import path from 'node:path'
import { expect, it } from 'vitest'
import { THEMES } from '../src/ui/app-context'

// A theme looks the same on a phone and on a computer (2026-12-04, from an iPhone: « pk les themes sont pas les memes
// sur iphone ? ya une autre typo sur le chalkdust »). Chalk dust asked for Chalkboard SE, which only Apple devices have,
// and every theme without a typeface of its own asked for the system font: a Linux laptop drew them in its own
// Adwaita Sans, an iPhone in Chalkboard SE or SF Pro. So the face that draws a theme's text is always one weevils
// ships (an @font-face on a file in src/fonts, its licence beside it): the first family of every font stack the apps'
// stylesheets set. The names after it only stand in for a character outside the shipped subsets, or for the moment
// before the file arrives.

// One exception, asked with the theme (17 Dec, « que des truc dispo en 2003 … pas de language ou librairy ou rien
// qui existait pas »): 2003 (src/ui/y2003/CHALLENGE.md) wears the faces a PC or a Mac had in 2003, from the device, as
// a 2003 product did; a web font would break its challenge. Only its own token block and its own sheet, and only these
// faces; Bitstream Vera (16 April 2003) is what a Linux machine draws in their place, an iPhone has Verdana itself.
const Y2003_FACES = ['Verdana', 'Tahoma', 'Trebuchet MS', 'Lucida Console']
const Y2003_SHEET = path.join('src', 'ui', 'y2003', 'y2003.css')
const Y2003_BLOCK = /:root\[data-theme='y2003'\] \{[^}]*\}/g

const ROOTS = ['src', 'next/src']
const sheets = ROOTS.flatMap((root) =>
  (fs.readdirSync(root, { recursive: true }) as string[]).filter((f) => f.endsWith('.css')).map((f) => path.join(root, f)),
).map((file) => ({ file, css: fs.readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '') }))
const licences = fs.readFileSync('src/fonts/LICENSES.md', 'utf8')

/** Every family an @font-face declares, with the files it serves. */
const faces = new Map<string, string[]>()
for (const { file, css } of sheets)
  for (const m of css.matchAll(/@font-face\s*\{([^}]*)\}/g)) {
    const family = /font-family:\s*['"]([^'"]+)['"]/.exec(m[1])![1]
    const urls = [...m[1].matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)].map((u) => path.join(path.dirname(file), u[1]))
    faces.set(family, [...(faces.get(family) ?? []), ...urls])
  }

/** The items of a font stack, commas inside var(…) kept. */
function stack(value: string): string[] {
  const out: string[] = []
  let depth = 0
  let cur = ''
  for (const ch of value) {
    if (ch === '(') depth++
    if (ch === ')') depth--
    if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = '' } else cur += ch
  }
  return [...out, cur.trim()].filter(Boolean)
}
const unquote = (s: string) => s.replace(/^['"]|['"]$/g, '')
/** Inherits it, or takes it from a custom property, itself checked where it is set. */
const deferred = (first: string) => /^(inherit|initial|unset|revert)$/.test(first) || first.startsWith('var(--')

it('serves every face it declares from src/fonts, with its licence, and never a font of the device', () => {
  expect([...faces.keys()]).toEqual(expect.arrayContaining(['Adwaita Sans', 'Noto Sans Mono']))
  for (const { css } of sheets)
    for (const m of css.matchAll(/@font-face\s*\{([^}]*)\}/g)) {
      expect(m[1], 'no local(): it would draw whatever the device has').not.toMatch(/local\(/)
      expect(m[1]).not.toMatch(/url\(\s*['"]?(https?:|\/\/)/)
      expect(m[1]).toMatch(/font-display:\s*swap/)
    }
  for (const [family, files] of faces) {
    expect(files.length, family).toBeGreaterThan(0)
    for (const f of files) {
      expect(fs.existsSync(f), f).toBe(true)
      expect(path.dirname(f)).toBe(path.join('src', 'fonts'))
      const name = path.basename(f).replace(/-latin.*$/, '')
      expect(licences, `${name} in src/fonts/LICENSES.md`).toContain(`\`${name}\``)
    }
  }
})

it('every font stack the stylesheets set starts with a face weevils ships', () => {
  const props = /(?:^|[;{\s])(font-family|font|--font|--font-display|--who-font|--mono)\s*:\s*([^;}]+)/g
  const seen: string[] = []
  for (const { file, css } of sheets) {
    const body = css.replace(/@font-face\s*\{[^}]*\}/g, '').replace(Y2003_BLOCK, '')
    for (const m of body.matchAll(props)) {
      let value = m[2].trim().replace(/\s*!important$/, '')
      // The shorthand: the families come after the size (and line height).
      if (m[1] === 'font') {
        if (deferred(value)) continue
        const families = /(?:^|\s)[\d.]+(?:px|rem|em|%)(?:\/[\d.]+\w*)?\s+(.+)$/.exec(value)
        if (!families) continue
        value = families[1]
      }
      const first = stack(value)[0]
      seen.push(`${file}: ${first}`)
      if (deferred(first)) continue
      if (file === Y2003_SHEET) { expect(Y2003_FACES, `${file}: ${value}`).toContain(unquote(first)); continue }
      expect(faces.has(unquote(first)), `${file}: ${m[1]}: ${value}`).toBe(true)
    }
  }
  expect(seen.length).toBeGreaterThan(10)
})

/** The custom properties a theme sets (src/styles.css), across its blocks; the :root block for the rest. */
const styles = sheets.find((s) => s.file === path.join('src', 'styles.css'))!.css
function vars(selector: string) {
  const out: Record<string, string> = {}
  for (const m of styles.matchAll(/([^{}]+)\{([^}]*)\}/g))
    if (m[1].split(',').some((sel) => sel.trim() === selector))
      for (const v of m[2].matchAll(/--([\w-]+):\s*([^;]+);/g)) out[v[1]] = v[2].trim()
  return out
}

it.each(THEMES)('%s draws its text and its code in faces weevils ships', (theme) => {
  const root = vars(':root')
  const own = vars(`:root[data-theme='${theme}']`)
  for (const key of ['font', 'mono']) {
    const value = own[key] ?? root[key]
    expect(value, `${theme} --${key}`).toBeTruthy()
    if (theme === 'y2003') { expect(Y2003_FACES, `${theme} --${key}: ${value}`).toContain(unquote(stack(value)[0])); continue }
    expect(faces.has(unquote(stack(value)[0])), `${theme} --${key}: ${value}`).toBe(true)
  }
})

it('chalk dust wears the app\'s own face, the one a Linux laptop showed: not Chalkboard SE, not chalkboard\'s Kalam', () => {
  expect(unquote(stack(vars(':root').font)[0])).toBe('Adwaita Sans')
  expect(vars(":root[data-theme='chalkdust']").font).toBe(vars(':root').font)
})

it('no component names a font family of its own', () => {
  const code = ROOTS.flatMap((root) =>
    (fs.readdirSync(root, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f)).map((f) => path.join(root, f)),
  )
  for (const f of code) expect(fs.readFileSync(f, 'utf8'), f).not.toMatch(/fontFamily\s*:\s*['"`]|font-family\s*[:=]\s*['"]?[A-Za-z'"]/)
})
