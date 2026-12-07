// @vitest-environment happy-dom
// The person's own layer on a device (src/custom-layer.ts, src/ui/own-layer.tsx): loaded after the app's styles, their
// themes in the list by their own names, and never able to keep weevils from opening: a layer that hides the app or
// keeps the page falling over is left out, with one calm line.
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CustomConfig } from '../shared/own-layer.ts'

const L = await import('./custom-layer')
const { Ctx, themeOf, themeColor } = await import('./ui/app-context')
const { OwnLayer } = await import('./ui/own-layer')
const { ThemeLine } = await import('./ui/prefs')
const { setLang } = await import('./i18n')
type Theme = import('./ui/app-context').Theme

const LAYER: CustomConfig = { rev: 'r1', style: true, themes: [{ id: 'my-sunset', name: 'Sunset', color: '#ff8a3d' }] }
const links = () => [...document.querySelectorAll<HTMLLinkElement>('link[data-own-layer]')].map((l) => l.getAttribute('href'))
const flag = () => JSON.parse(localStorage.getItem(L.BOOT_KEY) ?? 'null')

let root: Root
let host: HTMLElement
beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  document.querySelectorAll('link[data-own-layer]').forEach((l) => l.remove())
  document.getElementById('root')?.remove()
  L.resetForTests()
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  setLang(null)
  vi.useRealTimers()
  document.querySelectorAll('style[data-test]').forEach((s) => s.remove())
})

describe('a theme of the person\'s own', () => {
  it('every build knows it (its styles come from the layer), named and coloured from the layer', () => {
    expect(themeOf('my-sunset')).toBe('my-sunset')
    expect(themeOf('my-')).toBeNull()
    expect(themeOf('not-a-theme')).toBeNull()
    L.setOwnThemes(LAYER.themes)
    expect(themeColor('my-sunset')).toBe('#ff8a3d')
    expect(themeColor('my-other')).toBe(themeColor('light'))
    expect(L.themeLabel('my-sunset', () => 'x')).toBe('Sunset')
    expect(L.themeLabel('my-deep-sea', () => 'x')).toBe('deep sea')
    expect(L.themeLabel('dark', (id) => `built-in ${id}`)).toBe('built-in dark')
  })
})

describe('the guard', () => {
  it('counts boots with the same layer; the third after two that fell over opens without it', () => {
    const now = 1_000_000_000
    expect(L.bootDecision(null, 'r1', false, now)).toEqual({ load: true, state: 'on', flag: { rev: 'r1', count: 1, at: now } })
    expect(L.bootDecision({ rev: 'r1', count: 1, at: now }, 'r1', false, now)).toEqual({ load: true, state: 'on', flag: { rev: 'r1', count: 2, at: now } })
    expect(L.bootDecision({ rev: 'r1', count: 2, at: now }, 'r1', false, now + 60_000)).toMatchObject({ load: false, state: 'skipped' })
    // A changed layer starts again, and so does the same one an hour later.
    expect(L.bootDecision({ rev: 'r1', count: 2, at: now }, 'r2', false, now)).toEqual({ load: true, state: 'on', flag: { rev: 'r2', count: 1, at: now } })
    expect(L.bootDecision({ rev: 'r1', count: 2, at: now }, 'r1', false, now + L.SKIP_MS)).toEqual({ load: true, state: 'on', flag: { rev: 'r1', count: 1, at: now + L.SKIP_MS } })
    expect(L.bootDecision(null, 'r1', true)).toMatchObject({ load: false, state: 'safe' })
  })

  it('loads the layer after the app\'s styles; a boot that stayed up clears its count', () => {
    vi.useFakeTimers()
    const states: string[] = []
    L.applyLayer(LAYER, { hash: '', onState: (s) => states.push(s) })
    expect(links()).toEqual(['/api/custom/themes/my-sunset.css?v=r1', '/api/custom/style.css?v=r1'])
    expect(document.head.lastElementChild?.matches('link[data-own-layer]')).toBe(true)
    expect(L.ownThemes()).toEqual(LAYER.themes)
    expect(flag()).toMatchObject({ rev: 'r1', count: 1 })
    // The sheets load: nothing hidden, and up long enough.
    document.querySelectorAll('link[data-own-layer]').forEach((l) => l.dispatchEvent(new Event('load')))
    vi.advanceTimersByTime(L.CLEAR_AFTER_MS + 10)
    expect(flag()).toBeNull()
    expect(states).toEqual(['on'])
  })

  it('two boots in a row that fell over: the next opens without the layer, then the line says so', () => {
    localStorage.setItem(L.BOOT_KEY, JSON.stringify({ rev: 'r1', count: 2, at: Date.now() }))
    const app = { snap: { config: { custom: LAYER } } } as unknown as React.ContextType<typeof Ctx>
    setLang('en')
    act(() => root.render(<Ctx.Provider value={app}><OwnLayer /></Ctx.Provider>))
    expect(links()).toEqual([])
    expect(L.ownThemes()).toEqual([])
    const line = host.querySelector('.own-layer-line')
    expect(line?.getAttribute('role')).toBe('status')
    expect(line?.textContent).toContain('Your own touches were left out this time: they kept weevils from opening.')
    // One tap and it is gone; nothing red about it.
    act(() => host.querySelector<HTMLElement>('.own-layer-line a')!.click())
    expect(host.querySelector('.own-layer-line')).toBeNull()
  })

  it('a layer that hides the app is taken back at once, and stays out for that layer', () => {
    vi.useFakeTimers()
    const app = document.createElement('div')
    app.id = 'root'
    document.body.appendChild(app)
    const states: string[] = []
    L.applyLayer(LAYER, { hash: '', onState: (s) => states.push(s) })
    // What the person's style.css did: the whole app hidden.
    const style = document.createElement('style')
    style.dataset.test = ''
    style.textContent = '#root { display: none }'
    document.head.appendChild(style)
    document.querySelectorAll('link[data-own-layer]').forEach((l) => l.dispatchEvent(new Event('load')))
    expect(states).toEqual(['on', 'skipped'])
    expect(links()).toEqual([])
    expect(flag()).toMatchObject({ rev: 'r1', count: L.FAILED_BOOTS })
    style.remove()
    // The next page load with the same layer opens without it, at once.
    L.resetForTests()
    const next: string[] = []
    L.applyLayer(LAYER, { hash: '', onState: (s) => next.push(s) })
    expect(next).toEqual(['skipped'])
    expect(links()).toEqual([])
  })

  it('#safe opens without it; an empty layer takes everything away', () => {
    const states: string[] = []
    L.applyLayer(LAYER, { hash: '#safe', onState: (s) => states.push(s) })
    expect(links()).toEqual([])
    L.resetForTests()
    L.applyLayer(LAYER, { hash: '#s=abc&safe', onState: (s) => states.push(s) })
    L.resetForTests()
    L.applyLayer(LAYER, { hash: '', onState: (s) => states.push(s) })
    expect(links()).toHaveLength(2)
    L.applyLayer(undefined, { hash: '', onState: (s) => states.push(s) })
    expect(links()).toEqual([])
    expect(L.ownThemes()).toEqual([])
    expect(states).toEqual(['safe', 'safe', 'on', 'off'])
  })

  it('a second run for the same page (React\'s strict mode) counts the boot once', () => {
    L.applyLayer(LAYER, { hash: '' })
    L.applyLayer(LAYER, { hash: '' })
    expect(flag()).toMatchObject({ rev: 'r1', count: 1 })
    expect(links()).toHaveLength(2)
  })
})

describe('the theme list', () => {
  it('the person\'s own themes come after weevils\' own, by their own names, and apply like any', async () => {
    const { THEMES } = await import('./ui/app-context')
    L.setOwnThemes(LAYER.themes)
    let theme: Theme = 'light'
    function App() {
      const [t, setT] = useState<Theme>('light')
      theme = t
      const ctx = { theme: t, setTheme: setT } as unknown as React.ContextType<typeof Ctx>
      return <Ctx.Provider value={ctx}><ThemeLine /></Ctx.Provider>
    }
    setLang('en')
    act(() => root.render(<App />))
    await act(async () => void host.querySelector<HTMLElement>('button.row')!.click())
    const rows = () => [...host.querySelectorAll('.theme-pick button.row')].map((r) => r.textContent!.replace(/\s+/g, ' ').trim())
    expect(rows()).toHaveLength(THEMES.length + 1)
    expect(rows().at(-1)).toBe('Sunset')
    await act(async () => void [...host.querySelectorAll<HTMLElement>('.theme-pick button.row')].at(-1)!.click())
    expect(theme).toBe('my-sunset')
    expect(host.querySelector('button.row')!.textContent).toContain('Sunset')
  })
})
