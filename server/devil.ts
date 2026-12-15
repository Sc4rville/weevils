// Devil mode : les messages de la bande du haut vont à un autre modèle (open-weight, hébergé par l'utilisateur),
// appelé par une API compatible OpenAI (chat/completions en streaming). Même fil que weevboss ; pas d'outils : il converse.
// Config : DEVIL_API_URL (ex. http://pc:8000/v1), DEVIL_API_KEY, DEVIL_MODEL dans ~/.config/weevils/env.

import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { Message } from '../shared/api.ts'
import { DATA_DIR } from './config.ts'
import { tr } from './i18n.ts'
import M from './i18n/devil.ts'

const FILE = path.join(DATA_DIR, 'devil.json')

export const devilConfig = () => {
  const url = process.env.DEVIL_API_URL?.trim()
  return url ? { url: url.replace(/\/+$/, ''), key: process.env.DEVIL_API_KEY?.trim() ?? '', model: process.env.DEVIL_MODEL?.trim() || 'default' } : null
}

let log: Message[] = (() => {
  try {
    return JSON.parse(fs.readFileSync(FILE, 'utf8')) as Message[]
  } catch {
    return []
  }
})()
/** Messages being answered or waiting their turn, and the chain that answers them one at a time, in the order sent. */
let pending = 0
let queue: Promise<void> = Promise.resolve()
/** The last message's time: each one's answer takes the millisecond after it, so the thread reads question, answer. */
let lastAt = 0

/** Les messages du devil mode, à mêler au fil de weevboss (marqués devil). */
export const devilMessages = () => log
export const devilWorking = () => pending > 0

function save() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true })
    fs.writeFileSync(FILE, JSON.stringify(log.slice(-200)))
  } catch {
    /* disque plein : on garde en mémoire */
  }
}

/** Le texte part au modèle avec l'historique récent du fil ; la réponse arrive en flux et s'écrit au fur et à mesure.
 *  A message sent while an answer is being written is never refused: its line shows at once, and it is answered next,
 *  in the order sent, with the answers before it in its context.
 *  words: its answer's text as it grows (undefined once done), for the live stream; given, it replaces the bump of each
 *  growth (whoever gives it bumps). */
export async function devilSend(text: string, history: Message[], bump: () => void, words?: (id: string, text: string | undefined) => void): Promise<{ id: string }> {
  const t = text.trim()
  if (!t) throw new Error(tr(M).empty)
  const now = Math.max(Date.now(), lastAt + 2)
  lastAt = now
  const asked: Message = { id: `devil-${now}-u`, role: 'user', text: t, at: now, devil: true }
  log.push(asked)
  const reply: Message = { id: `devil-${now}-${crypto.randomBytes(3).toString('hex')}`, role: 'assistant', text: '', at: now + 1, devil: true }
  pending++
  bump()
  const turn = async () => {
    // Its answer shows when its turn comes: the one growing is always the last.
    log.push(reply)
    bump()
    const cfg = devilConfig()
    if (!cfg) {
      // Pas de modèle configuré : le fil le dit, en vert, à la place de la réponse.
      reply.text = tr(M).notReady
      return
    }
    // The thread as sent, with the devil's lines as they are now (the answers written while it waited).
    const known = new Map(log.map((m) => [m.id, m]))
    const seen = new Set(history.map((m) => m.id))
    const since = history.at(-1)?.at ?? 0
    const context = [...history.map((m) => known.get(m.id) ?? m), ...log.filter((m) => !seen.has(m.id) && m.at > since && m.at < now)]
      .filter((m) => (m.role === 'user' || m.role === 'assistant') && m.text)
      .sort((a, b) => a.at - b.at)
      .slice(-20)
      .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.text.slice(0, 4000) }))
    try {
      await devilStream(cfg, [...context, { role: 'user', content: t }], (all) => { reply.text = all }, words ? () => words(reply.id, reply.text) : bump)
    } catch (e) {
      reply.text = reply.text || devilTrouble(e)
    } finally {
      words?.(reply.id, undefined)
    }
  }
  // Nothing before it: its turn starts now, as the call returns.
  queue = (pending === 1 ? turn() : queue.then(turn)).catch(() => undefined).finally(() => {
    pending--
    save()
    bump()
  })
  return { id: reply.id }
}

type Chat = { role: 'user' | 'assistant'; content: string }

/** One answer of the devil model, streamed: `words` gets the whole answer so far, `tick` at most every 150 ms. */
async function devilStream(cfg: NonNullable<ReturnType<typeof devilConfig>>, messages: Chat[], words: (all: string) => void, tick: () => void, signal?: AbortSignal): Promise<string> {
  const t0 = Date.now()
  const res = await fetch(`${cfg.url}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(cfg.key ? { authorization: `Bearer ${cfg.key}` } : {}) },
    body: JSON.stringify({ model: cfg.model, stream: true, messages }),
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(180_000)]) : AbortSignal.timeout(180_000),
  })
  if (!res.ok || !res.body) throw new Error(`${res.status} ${(await res.text().catch(() => '')).slice(0, 160)}`)
  let all = ''
  let buf = ''
  let last = 0
  const dec = new TextDecoder()
  for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
    buf += dec.decode(chunk, { stream: true })
    const lines = buf.split('\n')
    buf = lines.pop() ?? ''
    for (const line of lines) {
      const m = /^data: (.*)$/.exec(line.trim())
      if (!m || m[1] === '[DONE]') continue
      try {
        all += JSON.parse(m[1]).choices?.[0]?.delta?.content ?? ''
      } catch {
        /* ligne partielle */
      }
    }
    words(all)
    if (Date.now() - last > 150) {
      last = Date.now()
      tick()
    }
  }
  console.log(`[devil] réponse en ${Date.now() - t0} ms`)
  return all
}

/** Injoignable (PC éteint, adresse vide) : une phrase simple, pas l'erreur brute. */
function devilTrouble(e: unknown): string {
  const unreachable = /fetch failed|ECONNREFUSED|ENOTFOUND|EHOSTUNREACH|ETIMEDOUT|timeout/i.test(`${(e as Error).message} ${String((e as { cause?: unknown }).cause ?? '')}`)
  console.error(`[devil] ${(e as Error).message}`)
  return unreachable ? tr(M).notReady : tr(M).failed((e as Error).message)
}

/** A side talk's turn sent to the devil model (server/side-talks.ts, a turn marked devil): the talk so far as context,
 *  its words streamed into the talk as they come; the stop sign aborts it, its words so far kept. */
export async function devilTalk(turns: { who: 'you' | 'boss'; text: string; kind?: string }[], text: string, hooks: { draft: (t: string) => void; stoppable?: (stop: () => void) => void }): Promise<{ text: string; ms: number }> {
  const t0 = Date.now()
  const cfg = devilConfig()
  if (!cfg) return { text: tr(M).notReady, ms: 0 }
  const context: Chat[] = turns.filter((x) => !x.kind && x.text).slice(-20).map((x) => ({ role: x.who === 'you' ? 'user' : 'assistant', content: x.text.slice(0, 4000) }))
  const stop = new AbortController()
  hooks.stoppable?.(() => stop.abort())
  let words = ''
  try {
    words = await devilStream(cfg, [...context, { role: 'user', content: text }], (all) => { words = all; hooks.draft(all) }, () => undefined, stop.signal)
  } catch (e) {
    if (stop.signal.aborted) return { text: words, ms: Date.now() - t0 }
    words = words || devilTrouble(e)
  }
  return { text: words, ms: Date.now() - t0 }
}
