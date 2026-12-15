// The talks' routes where the caller's language and what it sends matter (server/talks.ts talksRoutes): a talk brought
// by a command is written in the language the person reads weevils in, the mental age is only moved by a number, and
// a telling that fails answers a plain sentence. Apart from talks.test.ts: the reader's language is kept for the
// whole module once an app told it.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type http from 'node:http'
import { beforeEach, expect, it, vi } from 'vitest'
import { markInternal } from './http.ts'
import { requestLang, setLang, withLang } from './i18n.ts'
import { Talks, talksRoutes, type WriteAsk } from './talks.ts'

let dir = ''
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'talks-routes-')); setLang('en', true) })

const rig = (d: Partial<ConstructorParameters<typeof Talks>[0]> = {}) => {
  const talks = new Talks({ file: path.join(dir, 'talks.json'), ...d })
  const got: { status?: number; body?: any } = {}
  let body: unknown = {}
  const routes = talksRoutes(talks, (_res, status, b) => void ((got.status = status), (got.body = b)), async () => body, { speaksForUser: () => true, projects: () => [], from: () => 'weevboss' })
  /** A call as the server makes it: every request runs in its own language, the installation's unless it names one. */
  const call = async (method: string, url: string, sent: unknown = {}, headers: Record<string, string> = {}) => {
    body = sent
    const u = new URL(url, 'http://x')
    const r = routes.find(([m, re]) => m === method && re.test(u.pathname))!
    const req = { headers, socket: {}, url } as unknown as http.IncomingMessage
    // The command's own door: a request from this machine.
    markInternal(req)
    await withLang(requestLang(req), () => r[2](req, {} as http.ServerResponse, u, r[1].exec(u.pathname)!.slice(1)))
    return got
  }
  return { talks, call, got }
}

it('a talk a command brings is written in the language the person reads weevils in, not the installation’s', async () => {
  const prompts: string[] = []
  const write = async (p: string, o: WriteAsk) => { if (o.kind === 'telling') prompts.push(p); return 'Tout va bien\n\nOn a **réparé** le panier.' }
  const r = rig({ write })
  // An English installation, and no app has told its language yet: English.
  await r.call('POST', '/api/talks/post', { headline: 'The tests pass again', kind: 'news', facts: ['412 passed'] })
  expect(r.got.status).toBe(200)
  await vi.waitFor(() => expect(prompts).toHaveLength(1))
  expect(prompts[0]).toContain('Write it in English')
  // The person's app is in French (it says so with each of its requests).
  requestLang({ headers: { 'x-weevils-locale': 'fr' } })
  await r.call('POST', '/api/talks/post', { headline: 'Le premier client a payé', kind: 'news', facts: ['Un paiement de 29 le 7 déc.'] })
  expect(r.got.status).toBe(200)
  await vi.waitFor(() => expect(prompts).toHaveLength(2))
  expect(prompts[1]).toContain('Write it in Français. Tutoie la personne')
  // Its thread is answered in French too, whatever language the request that writes in it runs in.
  const answers: string[] = []
  const id = r.got.body.talk.id as string
  const again = rig({ file: path.join(dir, 'talks.json'), write: async (p, o) => { if (o.kind === 'answer') answers.push(p); return 'Oui.' } })
  await again.call('POST', `/api/talks/${id}/say`, { text: 'combien ?' })
  expect(answers[0]).toContain('Write your answer in Français')
  // A refusal is the command's answer: in that language as well.
  await r.call('POST', '/api/talks/post', { headline: 'Le premier client a payé', kind: 'news', facts: ['f'] })
  expect(r.got).toMatchObject({ status: 400, body: { error: 'Ce sujet a déjà été abordé récemment.' } })
  // A call that names its language keeps it.
  await r.call('POST', '/api/talks/post?lang=en', { headline: 'The backup ran tonight', kind: 'news', facts: ['f'], test: true })
  await vi.waitFor(() => expect(prompts).toHaveLength(3))
  expect(prompts[2]).toContain('Write it in English')
})

it('the mental age is only moved by a number: an empty or broken body is refused and changes nothing', async () => {
  const r = rig()
  await r.call('POST', '/api/talks/age', { age: 9 })
  expect(r.got).toMatchObject({ status: 200, body: { age: 9 } })
  for (const sent of [{}, { age: null }, { age: 'abc' }, { age: '' }, null]) {
    await r.call('POST', '/api/talks/age', sent)
    expect(r.got, JSON.stringify(sent)).toMatchObject({ status: 400, body: { error: 'A mental age is a number from 1 to 14.' } })
    expect(r.talks.age()).toBe(9)
  }
  await r.call('POST', '/api/talks/age', { age: '12' })
  expect(r.got).toMatchObject({ status: 200, body: { age: 12 } })
  await r.call('POST', '/api/talks/age', { age: 99 })
  expect(r.got).toMatchObject({ status: 200, body: { age: 14 } })
})

it('a telling the model fails answers a plain sentence from the catalog, never the failure’s own words', async () => {
  let n = 0
  const r = rig({ write: async () => { n++; throw new Error('side turn ended without an answer') } })
  const t = r.talks.post({ facts: ['f'], headline: 'A fork', kind: 'fork' })
  await new Promise((go) => setTimeout(go, 20))
  await r.call('POST', `/api/talks/${t.id}/telling`, { age: 7 })
  expect(r.got).toEqual({ status: 400, body: { error: 'No AI can write this right now.' } })
  await r.call('POST', `/api/talks/${t.id}/telling`, { age: 7 }, { 'x-weevils-locale': 'fr' })
  expect(r.got).toEqual({ status: 400, body: { error: 'Aucune IA ne peut écrire ça pour l’instant.' } })
  // Asked five more times: the model is not run again (once at creation, once for age 7).
  for (let k = 0; k < 5; k++) await r.call('POST', `/api/talks/${t.id}/telling`, { age: 7 })
  expect(n).toBe(2)
  // No age, null or a word: the person's own age, as the card shows it.
  const ok = rig({ file: path.join(dir, 'ok.json'), write: async () => 'All good\n\nIt works.' })
  const u = ok.talks.post({ facts: ['f'], headline: 'A fork', kind: 'fork' })
  ok.talks.setAge(3)
  for (const sent of [{}, { age: null }, { age: 'abc' }]) {
    await ok.call('POST', `/api/talks/${u.id}/telling`, sent)
    expect(ok.got, JSON.stringify(sent)).toMatchObject({ status: 200, body: { age: 3 } })
  }
})
