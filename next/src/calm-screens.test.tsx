// @vitest-environment happy-dom
// The rare full-screen states of weevils next (calm-screens.tsx, data.ts): a machine that doesn't answer is never taken
// for a sign-out, a refused login link and a wrong code each say so in one plain sentence of the catalog, in the
// person's language, and the connection dropping with the app open shows one small turning line.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { setLang } from '../../src/i18n/index.ts'

for (let p: object | null = HTMLElement.prototype; p; p = Object.getPrototypeOf(p)) if (Object.hasOwn(p, 'animate')) delete (p as { animate?: unknown }).animate
const { Away, Reconnecting, SignIn } = await import('./calm-screens.tsx')
const { authOfFailure } = await import('./data.ts')

let root: Root
let host: HTMLDivElement
beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  setLang('en')
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})
const render = async (el: React.ReactNode) => { await act(async () => root.render(el)) }
const typeAndSend = async (code: string) => {
  const input = host.querySelector('input')!
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  await act(async () => { set.call(input, code); input.dispatchEvent(new Event('input', { bubbles: true })) })
  await act(async () => { host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) })
}

it('signed out only when weevils says so: no answer or a restarting server is « away », never the code screen', () => {
  expect(authOfFailure(Object.assign(new Error('x'), { status: 401 }))).toBe('out')
  expect(authOfFailure(Object.assign(new Error('x'), { status: 403 }))).toBe('out')
  // A refused login link (too many tries) is weevils answering: not a machine away, no endless retry.
  expect(authOfFailure(Object.assign(new Error('x'), { status: 429 }))).toBe('out')
  expect(authOfFailure(new TypeError('your machine isn’t answering'))).toBe('away')
  expect(authOfFailure(Object.assign(new Error('x'), { status: 502 }))).toBe('away')
  expect(authOfFailure(Object.assign(new Error('x'), { status: 503 }))).toBe('away')
})

it('the sign-in reads the catalog: a plain sentence, the field named, a wrong code said as a sentence', async () => {
  const login = async () => { throw Object.assign(new Error('wrong code'), { status: 401 }) }
  await render(<SignIn login={login} />)
  expect(host.textContent).toContain('Open your weevils login link, or type your access code.')
  expect(host.querySelector('input')!.getAttribute('placeholder')).toBe('Access code')
  await typeAndSend('nope')
  expect(host.textContent).toContain('That code doesn’t match. Check it, or open your login link.')
  // Never the server's bare words.
  expect(host.textContent).not.toMatch(/^wrong code$|wrong code$/m)
})

it('a login link weevils refused says so at once; too many tries asks to wait', async () => {
  const login = async () => { throw Object.assign(new Error('too many'), { status: 429 }) }
  await render(<SignIn login={login} linkFailed />)
  expect(host.textContent).toContain('That login link no longer works. Type your access code.')
  await typeAndSend('again')
  expect(host.textContent).toContain('Too many tries at once. Wait a minute, then try again.')
})

it('in French, the same screens in French', async () => {
  setLang('fr')
  await render(<><SignIn login={async () => {}} linkFailed /><Away retry={() => {}} /></>)
  expect(host.textContent).toContain('Ouvre ton lien de connexion weevils, ou tape ton code d’accès.')
  expect(host.textContent).toContain('Ce lien de connexion ne marche plus.')
  expect(host.textContent).toContain('Ta machine ne répond pas pour l’instant.')
})

it('a machine that does not answer: one calm line, no code asked, and « Try now » asks again', async () => {
  let asked = 0
  await render(<Away retry={() => { asked++ }} />)
  expect(host.textContent).toContain('Your machine isn’t answering right now.')
  expect(host.querySelector('input')).toBeNull()
  const link = host.querySelector<HTMLAnchorElement>('a.living.lk-do')!
  expect(link.textContent).toBe('Try now')
  await act(async () => link.click())
  expect(asked).toBe(1)
})

it('the connection dropping shows a resting weevil (the walk belongs to the writing, 2026-12-18) with a screen-reader announcement', async () => {
  await render(<Reconnecting />)
  const band = host.querySelector('.nx-reconnecting')!
  expect(band.querySelector('.wv-mark .resting')).not.toBeNull()
  expect(band.querySelector('.wv-announcement[role=status]')?.textContent).toBe('reconnecting…')
})
