// @vitest-environment happy-dom
// The person's own files (server/own-files.ts), opened from their column: the repos' explorer on their config folder,
// a settings file with its names only, a key with its name only, never an edit.
import { act, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { setLang } from '../i18n'
const api = vi.hoisted(() => ({ ownFiles: vi.fn(), ownFile: vi.fn() }))
const push = vi.hoisted(() => vi.fn())
vi.mock('../api', () => ({ api, ApiError: class extends Error {} }))
vi.mock('./app-context', () => ({ useApp: () => ({ snap: { projects: [], machines: [{ id: 'vps' }], config: { own: { name: 'alexvils' } }, main: [] }, colors: {}, push }) }))
vi.mock('./shell', () => ({ Shell: ({ kicker, title, children }: { kicker?: string; title?: string; children: ReactNode }) => <main><h1>{kicker} · {title}</h1>{children}</main>, FootError: () => null, swapPage: () => {} }))
vi.mock('./ask', () => ({ useAsk: () => ({}), AskVoice: () => null, AskPanel: () => null, nativeSelection: { explained: false }, askSources: new WeakMap() }))
const { PageView } = await import('./pages')

it('lists their folder like a repo, folders first, and opens a file of it', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }); setLang('en')
  const host = document.createElement('div'); document.body.append(host)
  const root = createRoot(host)
  api.ownFiles.mockResolvedValue({ files: ['env', 'memory.json', 'custom/style.css', 'custom/themes/my-dusk.css', 'remotes/pc.token'] })
  try {
    await act(async () => root.render(<PageView page={{ kind: 'own-files' }} />))
    expect(host.querySelector('h1')!.textContent).toBe('alexvils · Your files')
    const rows = [...host.querySelectorAll('button.row')].map((b) => b.textContent ?? '')
    expect(rows[0]).toContain('custom')
    expect(rows[1]).toContain('remotes')
    expect(rows.slice(2).join('|')).toContain('env')
    await act(async () => ([...host.querySelectorAll('button.row')].find((b) => b.textContent?.startsWith('custom')) as HTMLElement).click())
    expect(push).toHaveBeenLastCalledWith({ kind: 'own-files', dir: 'custom' })
    await act(async () => ([...host.querySelectorAll('button.row')].find((b) => b.textContent === 'env') as HTMLElement).click())
    expect(push).toHaveBeenLastCalledWith({ kind: 'own-file', path: 'env' })
  } finally { await act(async () => root.unmount()); host.remove(); setLang(null) }
})

it('a settings file says its values are hidden, a key shows nothing, neither can be edited', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }); setLang('en')
  const host = document.createElement('div'); document.body.append(host)
  const root = createRoot(host)
  try {
    api.ownFile.mockResolvedValueOnce({ path: 'env', size: 30, binary: false, truncated: false, masked: true, content: 'OPENAI_API_KEY=••••••\nEMPTY=' })
    await act(async () => root.render(<PageView page={{ kind: 'own-file', path: 'env' }} />))
    expect(api.ownFile).toHaveBeenLastCalledWith('env')
    expect(host.textContent).toContain('Your settings: names only, never the values.')
    expect(host.textContent).toContain('OPENAI_API_KEY=••••••')
    expect([...host.querySelectorAll('button')].some((b) => b.textContent === 'Edit Markdown')).toBe(false)
    api.ownFile.mockResolvedValueOnce({ path: 'vault.key', size: 0, binary: false, truncated: false, hidden: true, content: '' })
    await act(async () => root.render(<PageView page={{ kind: 'own-file', path: 'vault.key' }} />))
    expect(host.textContent).toContain('A key or a secret: weevils only shows its name.')
    expect(host.querySelector('.lines')).toBeNull()
  } finally { await act(async () => root.unmount()); host.remove(); setLang(null) }
})
