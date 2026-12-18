import { tr } from './i18n.ts'
import Tools from './i18n/codex-tools.ts'
// Lecture des transcripts Claude Code et Codex : découverte des sessions, lecture incrémentale, état (phase, file,
// sous-agents) qui pilote le statut et la confirmation de livraison. Vrais fichiers dans un dossier temporaire.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { TranscriptStore, toolSummary, waitingOf, weaveStops, type Transcript } from './transcripts.ts'

const DAY = 86400_000
const UUID = '0b6c1d2e-3f40-4a5b-8c6d-7e8f9a0b1c2d'
const CODEX_UUID = '11111111-2222-4333-8444-555555555555'
let root: string
let claudeDir: string
let codexDir: string
let store: TranscriptStore

const iso = (ms: number) => new Date(ms).toISOString()
const jsonl = (lines: unknown[]) => lines.map((l) => JSON.stringify(l) + '\n').join('')
const write = (file: string, lines: unknown[]) => {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, jsonl(lines))
}
const append = (file: string, lines: unknown[]) => fs.appendFileSync(file, jsonl(lines))
const claudeFile = (id = UUID) => path.join(claudeDir, '-home-u-projects-demo', `${id}.jsonl`)
/** Même arborescence que Codex : AAAA/MM/JJ, jour local. */
const codexFile = (at = Date.now(), id = CODEX_UUID) => {
  const d = new Date(at)
  const dir = path.join(codexDir, String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0'))
  return path.join(dir, `rollout-2026-11-09T10-00-00-${id}.jsonl`)
}
const user = (text: unknown, at: number, extra: Record<string, unknown> = {}) => ({ type: 'user', uuid: `u-${at}`, timestamp: iso(at), cwd: '/home/u/projects/demo', message: { role: 'user', content: text }, ...extra })
const assistant = (content: unknown[], at: number, extra: Record<string, unknown> = {}) => ({
  type: 'assistant',
  uuid: `a-${at}`,
  timestamp: iso(at),
  message: { id: `msg-${at}`, role: 'assistant', model: 'claude-x', content, ...extra },
})
const one = (): Transcript => {
  const all = store.all()
  expect(all).toHaveLength(1)
  return all[0]
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-transcripts-'))
  claudeDir = path.join(root, 'claude')
  codexDir = path.join(root, 'codex')
  store = new TranscriptStore(claudeDir, codexDir, 3 * DAY)
})
afterEach(() => fs.rmSync(root, { recursive: true, force: true }))

describe('scan : découverte', () => {
  it('trouve les sessions claude et codex ; id codex tiré du nom, puis de session_meta', () => {
    const now = Date.now()
    write(claudeFile(), [user('hello claude', now - 1000)])
    const cf = codexFile(now)
    write(cf, [{ type: 'response_item', timestamp: iso(now - 500), payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'hello codex' }] } }])
    expect(store.scan(now)).toBe(true)
    const byTool = Object.fromEntries(store.all().map((t) => [t.tool, t]))
    expect(byTool.claude.id).toBe(UUID)
    expect(byTool.claude.cwd).toBe('/home/u/projects/demo')
    expect(byTool.codex.id).toBe(CODEX_UUID)
    append(cf, [{ type: 'session_meta', timestamp: iso(now - 400), payload: { id: 'real-codex-id', cwd: '/home/u/projects/demo', originator: 'codex_cli_rs' } }])
    store.scan(now)
    expect(store.get('real-codex-id')?.cwd).toBe('/home/u/projects/demo')
    expect(store.get('real-codex-id')?.originator).toBe('codex_cli_rs')
  })

  it('un fichier plus vieux que la fenêtre récente est ignoré', () => {
    const now = Date.now()
    const f = claudeFile()
    write(f, [user('old', now - 5 * DAY)])
    fs.utimesSync(f, (now - 5 * DAY) / 1000, (now - 5 * DAY) / 1000)
    expect(store.scan(now)).toBe(false)
    expect(store.byFile.size).toBe(0)
  })

  it('un jour codex hors fenêtre n’est pas parcouru', () => {
    const now = Date.now()
    write(codexFile(now - 10 * DAY), [{ type: 'event_msg', timestamp: iso(now), payload: { type: 'task_started' } }])
    store.scan(now)
    expect(store.byFile.size).toBe(0)
  })

  it('sans aucune ligne datée : lu mais absent de la liste', () => {
    write(claudeFile(), [{ type: 'summary', summary: 'x' }])
    store.scan(Date.now())
    expect(store.byFile.size).toBe(1)
    expect(store.all()).toEqual([])
  })
})

describe('scan : ce qui ne change pas n’est pas relu', () => {
  it('a project folder is listed again only when it changed; its files are still read as they grow', () => {
    const now = Date.now()
    const f = claudeFile()
    write(f, [user('one', now - 1000)])
    const dir = path.dirname(f)
    // The folder's last change is old enough for its mtime to be trusted.
    fs.utimesSync(dir, (now - 10_000) / 1000, (now - 10_000) / 1000)
    const reads: string[] = []
    const real = fs.readdirSync
    const spy = ((p: fs.PathLike, ...rest: unknown[]) => {
      reads.push(String(p))
      return (real as (...a: unknown[]) => unknown)(p, ...rest)
    }) as typeof fs.readdirSync
    fs.readdirSync = spy
    try {
      expect(store.scan(now)).toBe(true)
      expect(reads.filter((r) => r === dir)).toHaveLength(1)
      append(f, [user('two', now - 500)])
      expect(store.scan(now)).toBe(true)
      expect(store.scan(now)).toBe(false)
      expect(reads.filter((r) => r === dir)).toHaveLength(1)
      expect(one().messages.map((m) => m.text)).toEqual(['one', 'two'])
      // A new session in that folder changes it: listed again, found.
      write(claudeFile(CODEX_UUID), [user('other', now - 200)])
      fs.utimesSync(dir, (now - 5000) / 1000, (now - 5000) / 1000)
      store.scan(now)
      expect(reads.filter((r) => r === dir)).toHaveLength(2)
      expect(store.all()).toHaveLength(2)
    } finally {
      fs.readdirSync = real
    }
  })

  it('a folder changed a moment ago is listed every time (its mtime may hide a second change)', () => {
    const now = Date.now()
    write(claudeFile(), [user('one', now - 1000)])
    store.scan(now)
    write(claudeFile(CODEX_UUID), [user('other', now - 200)])
    store.scan(now)
    expect(store.all()).toHaveLength(2)
  })

  it('a conversation asked for by id is read at once, even too old to follow or before any scan: never an empty thread', () => {
    const now = Date.now()
    const f = claudeFile()
    write(f, [user('redesign the app', now - 5 * DAY), assistant([{ type: 'text', text: 'Done: clean and readable.' }], now - 5 * DAY + 1000)])
    fs.utimesSync(f, (now - 5 * DAY) / 1000, (now - 5 * DAY) / 1000)
    store.scan(now)
    expect(store.get(UUID)).toBeUndefined()
    expect(store.adopt(UUID)?.messages.map((m) => m.text)).toEqual(['redesign the app', 'Done: clean and readable.'])
    // Followed from then on: what it writes next comes in with the scans.
    append(f, [user('here is the reply', now - 100)])
    expect(store.scan(now)).toBe(true)
    expect(store.get(UUID)?.messages.map((m) => m.text)).toEqual(['redesign the app', 'Done: clean and readable.', 'here is the reply'])
    // A Codex one by the id at the end of its file name; nothing for an id with no file, or not an id at all.
    const cf = codexFile(now)
    write(cf, [{ type: 'response_item', timestamp: iso(now - 500), payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'hello codex' }] } }])
    const fresh = new TranscriptStore(claudeDir, codexDir, 3 * DAY)
    expect(fresh.adopt(CODEX_UUID)?.messages.map((m) => m.text)).toEqual(['hello codex'])
    expect(fresh.adopt('22222222-2222-4333-8444-555555555555')).toBeUndefined()
    expect(fresh.adopt('../../etc/passwd')).toBeUndefined()
  })

  it('a file too old to follow is looked at again about every 30 s, or at once when its session gives news', () => {
    const now = Date.now()
    const f = claudeFile()
    write(f, [user('old', now - 5 * DAY)])
    fs.utimesSync(f, (now - 5 * DAY) / 1000, (now - 5 * DAY) / 1000)
    const stats: string[] = []
    const real = fs.statSync
    fs.statSync = ((p: fs.PathLike, ...rest: unknown[]) => {
      stats.push(String(p))
      return (real as (...a: unknown[]) => unknown)(p, ...rest)
    }) as typeof fs.statSync
    try {
      for (let i = 0; i < 20; i++) store.scan(now)
      expect(stats.filter((p) => p === f)).toHaveLength(1)
      store.scan(now)
      expect(stats.filter((p) => p === f)).toHaveLength(2)
      // Resumed: written again, and its hooks say so.
      append(f, [user('back', now - 100)])
      store.wake(UUID)
      expect(store.scan(now)).toBe(true)
      expect(one().messages.map((m) => m.text)).toEqual(['old', 'back'])
    } finally {
      fs.statSync = real
    }
  })
})

describe('scan : lecture incrémentale', () => {
  it('lit la suite seulement, attend la fin d’une ligne, repart de zéro si le fichier rétrécit', () => {
    const now = Date.now()
    const f = claudeFile()
    write(f, [user('first message', now - 3000)])
    expect(store.scan(now)).toBe(true)
    expect(store.scan(now)).toBe(false)
    expect(one().messages.map((m) => m.text)).toEqual(['first message'])

    append(f, [user('second message', now - 2000)])
    expect(store.scan(now)).toBe(true)
    expect(one().messages).toHaveLength(2)

    // Ligne en cours d'écriture : pas encore lue.
    const line = JSON.stringify(user('third message', now - 1000))
    fs.appendFileSync(f, line.slice(0, 20))
    store.scan(now)
    expect(one().messages).toHaveLength(2)
    fs.appendFileSync(f, line.slice(20) + '\n')
    store.scan(now)
    expect(one().messages.map((m) => m.text)).toEqual(['first message', 'second message', 'third message'])

    // Réécrit plus court : on repart de zéro.
    write(f, [user('rewritten', now - 500)])
    store.scan(now)
    expect(one().messages.map((m) => m.text)).toEqual(['rewritten'])
  })
})

describe('claude : phases et messages', () => {
  it('message → working ; réponse end_turn → idle', () => {
    const now = Date.now()
    const f = claudeFile()
    write(f, [user('build it', now - 3000)])
    store.scan(now)
    expect(one().phase).toBe('working')
    expect(one().workStartedAt).toBe(now - 3000)
    append(f, [assistant([{ type: 'text', text: 'done' }], now - 1000, { stop_reason: 'end_turn' })])
    store.scan(now)
    expect(one().phase).toBe('idle')
    expect(one().workStartedAt).toBeNull()
    expect(one().model).toBe('claude-x')
    expect(one().lastActivityAt).toBe(now - 1000)
  })

  it('modèle changé (/model) : celui de la dernière requête du fil principal, avant même sa première réponse', () => {
    const now = Date.now()
    const req = (model: string, at: number, querySource = 'repl_main_thread') => ({ type: 'api-request', timestamp: iso(at), querySource, params: { model } })
    const f = claudeFile()
    write(f, [user('go', now - 6000), assistant([{ type: 'text', text: 'ok' }], now - 5000, { model: 'claude-opus-5-5', stop_reason: 'end_turn' })])
    store.scan(now)
    expect(one().model).toBe('claude-opus-5-5')
    // Fable choisi : la requête part, la réponse n'est pas encore là.
    append(f, [user('next', now - 4000), req('claude-fable-5-1', now - 3900)])
    store.scan(now)
    expect(one().model).toBe('claude-fable-5-1')
    // Un sous-agent sur haiku, un message synthétique de Claude Code : le modèle de la session ne bouge pas.
    append(f, [req('claude-haiku-5-5', now - 3000, 'agent:custom'), assistant([{ type: 'text', text: 'x' }], now - 2500, { model: '<synthetic>' })])
    store.scan(now)
    expect(one().model).toBe('claude-fable-5-1')
  })

  it('appel d’outil : un événement « outil · détail »', () => {
    const now = Date.now()
    write(claudeFile(), [user('go', now - 3000), assistant([{ type: 'tool_use', id: 'tu1', name: 'Bash', input: { description: 'Build', command: 'npm run build' } }], now - 2000, { stop_reason: 'tool_use' })])
    store.scan(now)
    expect(one().phase).toBe('working')
    expect(one().messages.at(-1)).toMatchObject({ role: 'event', text: 'Bash · Build' })
  })

  it('when a session’s own command writes to git is noted, from its call to its result; a command that only reads is not', () => {
    const now = Date.now()
    write(claudeFile(), [
      user('go', now - 9000),
      assistant([
        { type: 'tool_use', id: 'c1', name: 'Bash', input: { command: 'cd /home/user/projects/shop-app && git add -A && git commit -q -m "feat(menu): one"' } },
        { type: 'tool_use', id: 'c2', name: 'Bash', input: { command: 'git -C /home/user/projects/shop-app log --oneline -5' } },
        { type: 'tool_use', id: 'r1', name: 'Read', input: { file_path: '/home/user/projects/shop-app/how-to-git-commit.md' } },
      ], now - 8000, { stop_reason: 'tool_use' }),
      user([{ type: 'tool_result', tool_use_id: 'c1', content: '' }, { type: 'tool_result', tool_use_id: 'c2', content: 'abc1234 feat(menu): one' }, { type: 'tool_result', tool_use_id: 'r1', content: 'git commit -m …' }], now - 6000),
      assistant([{ type: 'tool_use', id: 'c3', name: 'Bash', input: { command: 'git -C ../shop-app-menu cherry-pick abc1234' } }], now - 5000, { stop_reason: 'tool_use' }),
      user([{ type: 'tool_result', tool_use_id: 'c3', content: 'ok' }], now - 4000),
    ])
    store.scan(now)
    expect(one().gitWrites).toEqual([{ from: now - 8000, to: now - 6000 }, { from: now - 5000, to: now - 4000 }])
  })

  it('a Claude action keeps what its title is made from, and a command its short redacted result', () => {
    const now = Date.now()
    write(claudeFile(), [
      user('go', now - 4000),
      assistant([
        { type: 'tool_use', id: 'b1', name: 'Bash', input: { command: 'curl -H "Authorization: Bearer sk-abcdefghijklmnop" http://x/api' } },
        { type: 'tool_use', id: 'r1', name: 'Read', input: { file_path: '/home/u/projects/app/src/api.ts', offset: 100, limit: 26 } },
      ], now - 3000, { stop_reason: 'tool_use' }),
      user([{ type: 'tool_result', tool_use_id: 'b1', content: 'line\n'.repeat(600) + 'token=supersecretvalue' }, { type: 'tool_result', tool_use_id: 'r1', content: 'file body' }], now - 2000),
    ])
    store.scan(now)
    const [b, r] = one().messages.filter((m) => m.role === 'event')
    expect(b.toolDetails!.calls).toEqual([{ name: 'Bash' }])
    expect(b.toolDetails!.commands[0]).not.toContain('sk-abcdefghijklmnop')
    expect(b.toolDetails!.output!.length).toBeLessThanOrEqual(1500)
    expect(b.toolDetails!.outputTruncated).toBe(true)
    expect(r.toolDetails).toMatchObject({ calls: [{ name: 'Read' }], commands: [], args: { file: '/home/u/projects/app/src/api.ts', lines: '100-125' } })
    // A file's whole content is not a result worth keeping.
    expect(r.toolDetails!.output).toBeUndefined()
  })

  it('sidechain, méta et sorties de commandes ignorées', () => {
    const now = Date.now()
    write(claudeFile(), [
      user('real', now - 4000),
      user('from a subagent', now - 3500, { isSidechain: true }),
      user('meta', now - 3000, { isMeta: true }),
      user('<command-name>/model</command-name>', now - 2500),
      user('[Request interrupted by user]', now - 2000),
    ])
    store.scan(now)
    expect(one().messages.map((m) => m.text)).toEqual(['real'])
  })

  it('le résumé de compaction n’est ni un message de l’utilisateur ni un signe de travail', () => {
    const now = Date.now()
    write(claudeFile(), [
      user('real', now - 4000),
      assistant([{ type: 'text', text: 'Done.' }], now - 3000, { stop_reason: 'end_turn' }),
      user('This session is being continued from a previous conversation that ran out of context. Summary: …', now - 1000, { isCompactSummary: true, isVisibleInTranscriptOnly: true }),
    ])
    store.scan(now)
    expect(one().messages.map((m) => [m.role, m.text])).toEqual([['user', 'real'], ['assistant', 'Done.']])
    expect(one().firstPrompt).toBe('real')
    expect(one().phase).not.toBe('working')
  })

  it('deux parties de texte du même message assistant : un seul message', () => {
    const now = Date.now()
    const a = assistant([{ type: 'text', text: 'part one' }], now - 2000)
    const b = { ...assistant([{ type: 'text', text: 'part two' }], now - 1000), message: { ...a.message, content: [{ type: 'text', text: 'part two' }] } }
    write(claudeFile(), [user('q', now - 3000), a, b])
    store.scan(now)
    expect(one().messages.map((m) => [m.role, m.text])).toEqual([
      ['user', 'q'],
      ['assistant', 'part one\n\npart two'],
    ])
  })

  it('message signé : rôle orchestrator, texte sans signature', () => {
    const now = Date.now()
    write(claudeFile(), [user('[from:weevboss] fais le menu', now - 1000)])
    store.scan(now)
    expect(one().messages[0]).toMatchObject({ role: 'orchestrator', author: 'weevboss', text: 'fais le menu' })
  })

  it('messages that waited, joined by Claude Code into one turn: one bubble each, under its own name', () => {
    const now = Date.now()
    write(claudeFile(), [user('[from:chatgpt] first ask\n\n[The full chat](/t/01MA11KVH1SA8EM2A956VX7F2D)\n[from:chatgpt] second ask\n[from:weevboss] third, two lines\n\nstill third', now - 1000)])
    store.scan(now)
    const m = one().messages
    expect(m.map((x) => [x.role, x.author, x.text])).toEqual([
      ['orchestrator', 'chatgpt', 'first ask\n\n[The full chat](/t/01MA11KVH1SA8EM2A956VX7F2D)'],
      ['orchestrator', 'chatgpt', 'second ask'],
      ['orchestrator', 'weevboss', 'third, two lines\n\nstill third'],
    ])
    expect(new Set(m.map((x) => x.id)).size).toBe(3)
  })

  it('never cuts what weevboss is given to read: earlier signed messages quoted in its hidden block stay there', () => {
    const now = Date.now()
    write(claudeFile(), [user('[from:chatgpt] one ask ⟦weevils — the thread so far:\n[from:chatgpt] an older ask\n[from:weevboss] older⟧', now - 1000)])
    store.scan(now)
    expect(one().messages.map((x) => [x.author, x.text])).toEqual([['chatgpt', 'one ask ⟦weevils — the thread so far:\n[from:chatgpt] an older ask\n[from:weevboss] older⟧']])
  })
})

describe('claude : tour arrêté par la personne (Escape, le carré stop)', () => {
  it('le tour est fini, pendant une commande ou pendant qu’il écrit ; un nouveau message le relance', () => {
    const now = Date.now()
    const f = claudeFile()
    write(f, [user('run it', now - 9000), assistant([{ type: 'tool_use', id: 'tu1', name: 'Bash', input: { command: 'sleep 100' } }], now - 8000, { stop_reason: 'tool_use' })])
    store.scan(now)
    expect(one().phase).toBe('working')
    // Claude Code's lines when the stop lands during the command: the refused tool's result, then its own words.
    append(f, [user([{ type: 'tool_result', tool_use_id: 'tu1', is_error: true, content: "The user doesn't want to proceed with this tool use. The tool use was rejected." }, { type: 'text', text: '[Request interrupted by user for tool use]' }], now - 5000)])
    store.scan(now)
    expect(one()).toMatchObject({ phase: 'idle', workStartedAt: null, stoppedAt: now - 5000 })
    expect(one().messages.map((m) => m.text)).not.toContain('[Request interrupted by user for tool use]')
    append(f, [user('go on', now - 4000)])
    store.scan(now)
    expect(one().phase).toBe('working')
    // While it writes: a plain « [Request interrupted by user] ».
    append(f, [user([{ type: 'text', text: '[Request interrupted by user]' }], now - 2000)])
    store.scan(now)
    expect(one()).toMatchObject({ phase: 'idle', stoppedAt: now - 2000 })
    // Each stop is kept: the thread shows a quiet « Stopped » line at each one.
    expect(one().stops).toEqual([now - 5000, now - 2000])
  })

  it('weaveStops: a « Stopped » line at its time, never before the thread starts', () => {
    const m = (id: string, at: number) => ({ id, role: 'assistant' as const, text: id, at })
    const out = weaveStops([m('a', 10), m('b', 30)], [5, 20, 40])
    expect(out.map((x) => x.stopped ? `stop@${x.at}` : x.id)).toEqual(['a', 'stop@20', 'b', 'stop@40'])
    expect(out.find((x) => x.stopped)).toMatchObject({ role: 'event', text: '' })
    expect(weaveStops([m('a', 10)], undefined)).toEqual([m('a', 10)])
  })
})

describe('claude : file d’attente', () => {
  const queued = (prompt: string, at: number) => ({ type: 'attachment', uuid: `q-${at}`, timestamp: iso(at), attachment: { type: 'queued_command', prompt } })

  it('un message en file apparaît une fois, et sort de la file quand l’agent le reprend', () => {
    const now = Date.now()
    const f = claudeFile()
    write(f, [user('first', now - 5000), queued('next', now - 4000)])
    store.scan(now)
    expect(one().messages.map((m) => m.text)).toEqual(['first', 'next'])
    expect(one().queued.map((q) => q.key)).toEqual(['next'])
    append(f, [user('next', now - 4000)])
    store.scan(now)
    expect(one().messages.map((m) => m.text)).toEqual(['first', 'next'])
    expect(one().queued).toEqual([])
  })

  it('un pas plus récent vide la file de ce qui a été mis avant', () => {
    const now = Date.now()
    const f = claudeFile()
    write(f, [user('first', now - 5000), queued('a', now - 4000), queued('b', now - 3000)])
    store.scan(now)
    expect(one().queued).toHaveLength(2)
    append(f, [user([{ type: 'tool_result', tool_use_id: 'x', content: 'ok' }], now - 3500)])
    store.scan(now)
    expect(one().queued.map((q) => q.key)).toEqual(['b'])
  })
})

describe('claude: its own queue, read from its file', () => {
  const op = (operation: string, at: number, content?: string) => ({ type: 'queue-operation', operation, timestamp: iso(at), ...(content !== undefined ? { content } : {}) })
  const absorbed = (prompt: string, at: number) => ({ type: 'attachment', uuid: `q-${at}`, timestamp: iso(at), attachment: { type: 'queued_command', prompt } })
  const waiting = () => waitingOf(one()).map((m) => m.text)

  it('a message sent while it works waits, flagged, out of the thread; taken as the next turn it is in the thread once', () => {
    const now = Date.now()
    const f = claudeFile()
    write(f, [user('first', now - 9000), op('enqueue', now - 8000, 'second')])
    store.scan(now)
    expect(one().messages.map((m) => m.text)).toEqual(['first'])
    expect(waitingOf(one())).toMatchObject([{ role: 'user', text: 'second', queued: true, at: now - 8000 }])
    append(f, [op('dequeue', now - 5000), user('second', now - 5000)])
    store.scan(now)
    expect(waiting()).toEqual([])
    expect(one().messages.map((m) => m.text)).toEqual(['first', 'second'])
  })

  it('several wait in the order sent; one read inside the turn leaves the others waiting', () => {
    const now = Date.now()
    const f = claudeFile()
    write(f, [user('first', now - 9000), op('enqueue', now - 8000, 'a'), op('enqueue', now - 7000, 'b'), op('enqueue', now - 6000, 'c')])
    store.scan(now)
    expect(waiting()).toEqual(['a', 'b', 'c'])
    append(f, [op('remove', now - 5000, 'b'), absorbed('b', now - 5000)])
    store.scan(now)
    expect(waiting()).toEqual(['a', 'c'])
    expect(one().messages.map((m) => m.text)).toEqual(['first', 'b'])
  })

  it('read inside the turn with the thread\'s line written before the queue\'s: that one leaves, the others still wait', () => {
    const now = Date.now()
    const f = claudeFile()
    write(f, [user('first', now - 9000), op('enqueue', now - 8000, 'ok go ahead'), op('enqueue', now - 7000, 'ok'), op('enqueue', now - 6000, 'and b')])
    append(f, [absorbed('ok go ahead', now - 5000), op('remove', now - 5000, 'ok go ahead')])
    store.scan(now)
    expect(waiting()).toEqual(['ok', 'and b'])
    expect(one().messages.map((m) => m.text)).toEqual(['first', 'ok go ahead'])
  })

  it('two messages with the same words are two: the second still waits when the first is taken', () => {
    const now = Date.now()
    const f = claudeFile()
    write(f, [user('first', now - 9000), op('enqueue', now - 8000, 'ok'), op('enqueue', now - 7000, 'ok'), op('dequeue', now - 5000), user('ok', now - 5000)])
    store.scan(now)
    expect(waiting()).toEqual(['ok'])
    expect(one().messages.map((m) => m.text)).toEqual(['first', 'ok'])
  })

  it('messages taken together as one leave the queue together, and a word inside another word is not a match', () => {
    const now = Date.now()
    const f = claudeFile()
    write(f, [user('first', now - 9000), op('enqueue', now - 8000, 'fix the title'), op('enqueue', now - 7000, 'and the footer'), op('enqueue', now - 6500, 'ok')])
    append(f, [op('dequeue', now - 5000), user('fix the title\nand the footer look', now - 5000)])
    store.scan(now)
    expect(waiting()).toEqual(['ok'])
  })

  it('a background task\'s notification or a command in the queue is not a message, and keeps the count in step', () => {
    const now = Date.now()
    const f = claudeFile()
    write(f, [user('first', now - 9000), op('enqueue', now - 8000, '<task-notification>done</task-notification>'), op('enqueue', now - 7500, '/compact'), op('enqueue', now - 7000, 'mine')])
    store.scan(now)
    expect(waiting()).toEqual(['mine'])
    append(f, [op('dequeue', now - 6000)])
    store.scan(now)
    expect(waiting()).toEqual(['mine'])
  })

  it('a message signed by an agent waits as that agent\'s, not as the person\'s', () => {
    const now = Date.now()
    const f = claudeFile()
    write(f, [user('first', now - 9000), op('enqueue', now - 8000, '[from:weevboss] check the tests')])
    store.scan(now)
    expect(waitingOf(one())).toMatchObject([{ role: 'orchestrator', author: 'weevboss', queued: true }])
  })
})

describe('codex', () => {
  const ev = (type: string, payload: Record<string, unknown>, at: number) => ({ type, timestamp: iso(at), payload })

  it('début et fin de tâche, messages, appels d’outil, réglages', () => {
    const now = Date.now()
    const f = codexFile(now)
    write(f, [
      ev('session_meta', { id: CODEX_UUID, cwd: '/home/u/projects/demo', git: { branch: 'main' } }, now - 6000),
      ev('turn_context', { cwd: '/home/u/projects/demo', model: 'gpt-x', approval_policy: 'never' }, now - 5500),
      ev('event_msg', { type: 'task_started' }, now - 5000),
      ev('response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'list files' }] }, now - 5000),
      ev('response_item', { type: 'function_call', name: 'shell', arguments: '{"cmd":["ls","-la"]}', call_id: 'c1' }, now - 4000),
    ])
    store.scan(now)
    let t = one()
    expect(t).toMatchObject({ tool: 'codex', branch: 'main', model: 'gpt-x', approval: 'never', phase: 'working', workStartedAt: now - 5000 })
    expect(t.messages.map((m) => [m.role, m.text])).toEqual([
      ['user', 'list files'],
      ['event', `${tr(Tools).read} · ls`],
    ])
    append(f, [ev('response_item', { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'two files' }] }, now - 3000), ev('event_msg', { type: 'task_complete' }, now - 2000)])
    store.scan(now)
    t = one()
    expect(t.phase).toBe('idle')
    expect(t.workStartedAt).toBeNull()
    expect(t.messages.at(-1)).toMatchObject({ role: 'assistant', text: 'two files' })
  })

  it('labels free-form exec input without leaking code or changing user messages', () => {
    const now = Date.now()
    write(codexFile(now), [
      ev('response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'Continue mon travail' }] }, now - 2000),
      ev('response_item', { type: 'custom_tool_call', name: 'exec', input: 'await tools.exec_command({cmd:"curl https://secret:password@host"})', call_id: 'private-call' }, now - 1000),
    ])
    store.scan(now)
    expect(one().messages.map(m => m.text)).toEqual(['Continue mon travail', `${tr(Tools).command} · curl`])
  })

  it('links sanitized real command results while preserving boss briefs', () => {
    const now=Date.now()
    write(codexFile(now), [
      ev('response_item',{type:'message',role:'user',content:[{type:'input_text',text:'[from:weevboss] Keep the render running'}]},now-3000),
      ev('response_item',{type:'custom_tool_call',name:'functions.exec',input:'text(await tools.exec_command({cmd:"git status"}))',call_id:'cmd'},now-2000),
      ev('response_item',{type:'custom_tool_call_output',call_id:'cmd',output:[{type:'input_text',text:'Script completed'},{type:'input_text',text:JSON.stringify({output:'clean TOKEN=private'})}]},now-1000),
    ])
    store.scan(now)
    const messages=one().messages
    expect(messages[0]).toMatchObject({author:'weevboss'})
    expect(messages[1]).toMatchObject({text:`${tr(Tools).git} · git status`,toolDetails:{commands:['git status'],output:'Script completed\nclean TOKEN=[redacted]'}})
    expect(JSON.stringify(messages)).not.toContain('private')
  })

  it('consignes AGENTS.md injectées : pas un message de l’utilisateur', () => {
    const now = Date.now()
    write(codexFile(now), [ev('response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text: '# AGENTS.md instructions for /x' }] }, now - 1000)])
    store.scan(now)
    expect(store.byFile.size).toBe(1)
    expect(store.all()).toEqual([])
  })
})

describe('claude : sous-agents', () => {
  it('lit <session>/subagents/agent-*.jsonl : sa description pour nom, son dernier pas pour activité (détail : background.test.ts)', () => {
    const now = Date.now()
    const f = claudeFile()
    write(f, [user('go', now - 2000)])
    const dir = path.join(f.slice(0, -'.jsonl'.length), 'subagents')
    write(path.join(dir, 'agent-x.jsonl'), [{ type: 'user', timestamp: iso(now - 1500) }, assistant([{ type: 'tool_use', name: 'Grep', input: { pattern: 'TODO' } }], now - 1000)])
    fs.writeFileSync(path.join(dir, 'agent-x.meta.json'), JSON.stringify({ agentType: 'Explore', description: 'scan' }))
    store.scan(now)
    expect(one().subagents).toEqual([{ id: 'x', kind: 'agent', label: 'scan', activity: 'Grep · TODO', status: 'working', startedAt: now - 1500, endedAt: undefined }])
  })
})

describe('tour arrêté par une erreur (session coupée)', () => {
  const apiError = (text: string, error: string, at: number) => ({
    ...assistant([{ type: 'text', text }], at, { model: '<synthetic>', stop_reason: 'stop_sequence' }),
    isApiErrorMessage: true,
    error,
  })

  it('claude : réponse synthétique d’erreur → idle + stopError classée (quota, connexion, API) ; effacée par le message suivant', () => {
    const now = Date.now()
    const f = claudeFile()
    write(f, [user('build it', now - 5000), apiError('Claude AI usage limit reached|1794200000', 'rate_limit', now - 4000)])
    store.scan(now)
    expect(one()).toMatchObject({ phase: 'idle', workStartedAt: null, stopError: { at: now - 4000, reason: 'quota' } })
    append(f, [apiError('Failed to authenticate: OAuth session expired and could not be refreshed', 'authentication_failed', now - 3000)])
    store.scan(now)
    expect(one().stopError?.reason).toBe('auth')
    append(f, [apiError('API Error: 529 overloaded', 'unknown', now - 2500)])
    store.scan(now)
    expect(one().stopError).toMatchObject({ reason: 'api', text: 'API Error: 529 overloaded' })
    append(f, [user('try again', now - 2000)])
    store.scan(now)
    expect(one()).toMatchObject({ phase: 'working', stopError: undefined })
    expect(one().headless).toBeUndefined()
    append(f, [user('say ok', now - 1000, { entrypoint: 'sdk-cli' })])
    store.scan(now)
    expect(one().headless).toBe(true)
  })

  // weevboss's thread hides the login one (server/core.ts orchestratorMessages): never « Not logged in · Please run /login ».
  it('claude: Claude Code\'s own line is marked by its reason, the model\'s words are not', () => {
    const now = Date.now()
    const f = claudeFile()
    write(f, [user('am i logged in ?', now - 5000), apiError('Not logged in · Please run /login', 'authentication_failed', now - 4000)])
    store.scan(now)
    expect(one().messages.at(-1)).toMatchObject({ role: 'assistant', text: 'Not logged in · Please run /login', apiError: 'auth' })
    expect(one().stopError).toMatchObject({ reason: 'auth', at: now - 4000 })
    append(f, [user('hi', now - 2000), assistant([{ type: 'text', text: 'Hi!' }], now - 1000, { stop_reason: 'end_turn' })])
    store.scan(now)
    expect(one().messages.at(-1)?.apiError).toBeUndefined()
  })

  it('claude : une vraie réponse efface l’erreur ; compaction ratée → stopError', () => {
    const now = Date.now()
    const f = claudeFile()
    write(f, [user('go', now - 5000), apiError('API Error: 500', 'api_error', now - 4000), assistant([{ type: 'text', text: 'ok' }], now - 3000, { stop_reason: 'end_turn' })])
    store.scan(now)
    expect(one().stopError).toBeUndefined()
    append(f, [{ type: 'system', subtype: 'compact_error', level: 'error', content: 'Error during compaction: Conversation too long', timestamp: iso(now - 1000) }])
    store.scan(now)
    expect(one()).toMatchObject({ phase: 'idle', stopError: { reason: 'api' } })
  })

  it('codex : event_msg error → idle + stopError ; task_started l’efface', () => {
    const now = Date.now()
    const cf = codexFile(now)
    write(cf, [
      { type: 'event_msg', timestamp: iso(now - 3000), payload: { type: 'task_started' } },
      { type: 'event_msg', timestamp: iso(now - 2000), payload: { type: 'error', message: 'You have hit your usage limit.' } },
    ])
    store.scan(now)
    expect(one()).toMatchObject({ phase: 'idle', stopError: { reason: 'quota' } })
    append(cf, [{ type: 'event_msg', timestamp: iso(now - 1000), payload: { type: 'task_started' } }])
    store.scan(now)
    expect(one()).toMatchObject({ phase: 'working', stopError: undefined })
  })
})

describe('codex : messages entrants du relais', () => {
  const event = (type: string, payload: unknown, at: number) => ({ type, payload, timestamp: iso(at) })
  const incoming = (id: string, text: string, source = UUID) => ({ type: 'function_call_output', id, namespace: 'codex_tui', name: 'send_message_to_thread', output: `<codex_delegation>\n<source_thread_id>${source}</source_thread_id>\n<input>${text}</input>\n</codex_delegation>` })
  it('affiche les envois CLI et bridge une seule fois, dans leur ordre, avec leur auteur', () => {
    const now = Date.now(), file = codexFile(now)
    const first = incoming('fco-one', 'Vérifie le résultat &amp; reprends.')
    write(file, [
      event('response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text: '[from:weevboss] Premier brief' }] }, now - 4000),
      event('response_item', first, now - 3000),
      event('event_msg', { type: 'item_completed', item: { ...first, type: 'FunctionCallOutput' } }, now - 2999),
      event('response_item', { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'Je vérifie.' }] }, now - 2000),
      event('event_msg', { type: 'item_completed', item: { ...incoming('fco-two', '[from:alice] Autre point'), type: 'FunctionCallOutput' } }, now - 1000),
    ])
    store.authorOfThread = (id) => id === UUID ? 'weevboss' : undefined
    store.scan(now)
    expect(one().messages.map(({ role, author, text }) => ({ role, author, text }))).toEqual([
      { role: 'orchestrator', author: 'weevboss', text: 'Premier brief' },
      { role: 'orchestrator', author: 'weevboss', text: 'Vérifie le résultat & reprends.' },
      { role: 'assistant', author: undefined, text: 'Je vérifie.' },
      { role: 'orchestrator', author: 'weevboss', text: '[from:alice] Autre point' },
    ])
    expect(one().messages[0]).not.toHaveProperty('coordination')
    expect(one().messages[1]).toMatchObject({ sourceThreadId: UUID, author: 'weevboss' })
    expect(one().messages[1]).not.toHaveProperty('coordination')
    expect(one().messages[3]).not.toHaveProperty('coordination')
    expect(store.scan(now)).toBe(false)
    append(file, [event('response_item', incoming('fco-three', 'Vérifie le résultat &amp; reprends.'), now)])
    store.scan(now)
    expect(one().messages).toHaveLength(5) // A separate intentional message is kept.
    const reread = new TranscriptStore(claudeDir, codexDir, 3 * DAY)
    reread.authorOfThread = store.authorOfThread
    reread.scan(now)
    expect(reread.get(CODEX_UUID)?.messages).toEqual(one().messages)
  })
  it('keeps explicit boss briefs open while marking CLI agent coordination by its signature',()=>{
    const now=Date.now()
    write(codexFile(now), ['weevboss','codex','claude','agent'].map((author,i)=>event('response_item',{type:'message',role:'user',id:`sender-${i}`,content:[{type:'input_text',text:`[from:${author}] Same wording`}]},now-1000+i)))
    store.scan(now)
    const messages=one().messages
    expect(messages[0]).toMatchObject({role:'orchestrator',author:'weevboss'})
    expect(messages[0].coordination).toBeUndefined()
    for(const message of messages.slice(1))expect(message).toMatchObject({role:'orchestrator',coordination:true,text:'Same wording'})
  })
  it('ignore les sorties ordinaires, le contexte système et les enveloppes mal formées', () => {
    const now = Date.now()
    write(codexFile(now), [
      event('response_item', { ...incoming('wrong-tool', 'Secret'), namespace: 'exec' }, now - 4000),
      event('response_item', { ...incoming('malformed', 'Secret'), output: '<codex_delegation>system</codex_delegation>' }, now - 3000),
      event('response_item', { type: 'message', role: 'system', content: [{ text: 'Internal context' }] }, now - 2000),
      event('response_item', incoming('good', 'Message humain', CODEX_UUID), now - 1000),
    ])
    store.scan(now)
    expect(one().messages).toMatchObject([{ id: 'good', author: 'codex', text: 'Message humain' }])
    store.authorOfThread = () => 'weevboss'
    expect(store.scan(now)).toBe(true)
    expect(one().messages[0].author).toBe('weevboss')
  })
})


it('projects shared signed source metadata on Claude and Codex without changing real users or mail authors',()=>{
 const now=Date.now(), text='Hook integrated. Browser on your side.'
 write(claudeFile(),[user(`[from:codex;thread:source-codex] ${text}`,now-3000),user(text,now-2000),user('[from:marlow] Mail message',now-1000)])
 write(codexFile(now),[
  {type:'response_item',timestamp:iso(now-3000),payload:{id:'coord',type:'message',role:'user',content:[{type:'input_text',text:`[from:claude;thread:source-claude] ${text}`}]}},
  {type:'response_item',timestamp:iso(now-2000),payload:{id:'real-user',type:'message',role:'user',content:[{type:'input_text',text}]}},
 ])
 store.scan(now)
 expect(store.get(UUID)?.messages[0]).toMatchObject({role:'orchestrator',author:'codex',sourceThreadId:'source-codex',coordination:true,text})
 expect(store.get(CODEX_UUID)?.messages[0]).toMatchObject({role:'orchestrator',author:'claude',sourceThreadId:'source-claude',coordination:true,text})
 for(const id of [UUID,CODEX_UUID])expect(store.get(id)?.messages[1]).toMatchObject({role:'user',text})
 expect(store.get(UUID)?.messages[2]).toMatchObject({role:'orchestrator',author:'marlow',text:'Mail message'})
})

describe('étiquette d’un appel d’outil', () => {
  // Masquée avant d'être coupée : une valeur coupée au milieu n'est plus une valeur que les motifs reconnaissent.
  it('ne montre aucune partie d’une valeur, même coupée à 90 caractères', () => {
    const pad = 'cd /srv/app && ./scripts/run --verbose --env staging '
    const cases: [string, string[]][] = [
      [`${pad}EXAMPLE_TOKEN="first-part second-part third-part fourth-part fifth"`, ['first', 'second', 'third']],
      [`${pad}&& git clone https://alex:averylongpasswordvalue1234@example.com/x.git`, ['alex', 'averylong']],
      [`${pad}&& cd /srv/app/www1 && OPENAI=sk-abcdefghijklmnopqrstuvwxyz0123456789 run`, ['sk-a']],
      [`grep -cE "^EXAMPLE_API_KEY=" .env && grep -c "68fd4e2a" /srv/app/.cache/${'x'.repeat(40)}`, []],
    ]
    for (const [command, hidden] of cases) {
      const label = toolSummary('Bash', { command })
      expect(label.length).toBeLessThanOrEqual('Bash · '.length + 90)
      for (const h of hidden) expect(label, command).not.toContain(h)
    }
    // Un motif (la fin d'un texte entre guillemets ouvert avant le nom) n'est pas une valeur : rien n'est masqué.
    expect(toolSummary('Bash', { command: 'grep -cE "^EXAMPLE_API_KEY=" .env' })).toBe('Bash · grep -cE "^EXAMPLE_API_KEY=" .env')
    expect(toolSummary('Bash', { command: 'EXAMPLE_API_KEY=abc123 npm test' })).toBe('Bash · EXAMPLE_API_KEY=[redacted] npm test')
  })
})

it('projects only pending Claude searches with provenance, redaction, result matching and stop clearing', () => {
  const now = Date.now(), file = claudeFile()
  write(file, [user('Find documentation', now), assistant([{type:'tool_use',id:'s1',name:'WebSearch',input:{query:'docs token=private-value'}}], now+1)])
  store.scan(now+2)
  const t = one()
  expect(JSON.stringify(t.searches)).not.toContain('private-value')
  expect(t.searches?.[0]).toMatchObject({sourceThreadId:UUID,engine:'claude',callId:'s1',queries:['docs token=[redacted]']})
  append(file, [assistant([{type:'tool_use',id:'s2',name:'WebSearch',input:{query:'browser support'}}], now+3), user([{type:'tool_result',tool_use_id:'s1',content:'found'}],now+4)])
  store.scan(now+5)
  expect(t.searches?.map(s=>s.callId)).toEqual(['s2'])
  append(file,[user([{type:'tool_result',tool_use_id:'s2',content:'found'}],now+6)])
  store.scan(now+7)
  expect(t.searches).toEqual([])
})

it('tracks Codex wrapper and native recorded searches without treating completed native events as live', () => {
  const now=Date.now(), file=codexFile(now)
  const rec=(payload:unknown, n:number)=>({type:'response_item',timestamp:iso(now+n),payload})
  write(file,[{type:'session_meta',timestamp:iso(now),payload:{id:CODEX_UUID,cwd:'/home/user/demo'}},rec({type:'function_call',name:'functions.exec',call_id:'w',arguments:JSON.stringify({code:'const r = await tools.web__run({search_query:[{q:"accessible menus"}]});'})},1)])
  store.scan(now+2)
  const t=one()
  expect(t.searches?.[0]).toMatchObject({sourceThreadId:CODEX_UUID,engine:'codex',callId:'w',queries:['accessible menus']})
  append(file,[rec({type:'function_call_output',call_id:'w',output:'done'},3),rec({type:'web_search_call',id:'native',status:'completed',action:{query:'already finished'}},4)])
  store.scan(now+5)
  expect(t.searches).toEqual([])
  append(file,[rec({type:'web_search_call',id:'native',status:'in_progress',action:{query:'new topic'}},6)])
  store.scan(now+7)
  expect(t.searches?.[0].queries).toEqual(['new topic'])
  append(file,[{type:'event_msg',timestamp:iso(now+8),payload:{type:'turn_aborted'}}])
  store.scan(now+9)
  expect(t.phase).toBe('idle')
})

it('clears Codex searches on recorded item-completed outputs too',()=>{
 const now=Date.now(),file=codexFile(now)
 write(file,[{type:'session_meta',timestamp:iso(now),payload:{id:CODEX_UUID}}, {type:'response_item',timestamp:iso(now+1),payload:{type:'function_call',name:'web.run',call_id:'search',arguments:JSON.stringify({search_query:[{q:'browser support'}]})}}])
 store.scan(now+2)
 const t=one()
 expect(t.searches).toHaveLength(1)
 append(file,[{type:'event_msg',timestamp:iso(now+3),payload:{type:'item_completed',item:{type:'FunctionCallOutput',call_id:'search',output:'done'}}}])
 store.scan(now+4)
 expect(t.searches).toEqual([])
})
