import type { ModelControls, ModelSelection } from '../shared/model-controls'
import type { UpdateInfo, UpdateMode } from '../shared/updates.ts'
// Client de weevilsd : appels REST + flux temps réel (SSE). Aucune donnée fictive.

import { deliver, awaitDelivery } from './outbox'
import { automatedBrowser, automatedHeaders } from './automated'
import OM from './i18n/outbox'
import { useCallback, useEffect, useRef, useState } from 'react'
import { noteOwnHosts } from './ui/own-hosts'
import { whenDrawn } from './ui/on-screen'
import type { AskResult, Brick, Device, KeyAsk } from '../shared/setup.ts'
import type { BringView } from '../shared/bring.ts'
import type { SuggestMode } from '../shared/suggest-mode.ts'
import type { LabState } from '../shared/lab.ts'
import { getLang, localeHeaders, subscribeLang, tr, type Lang } from './i18n'
import M from './i18n/app'
import type { FsListing, InfraDetail, SpendSummary, TokenRate, UsageInfo, UsageToday } from '../shared/infra.ts'
import type { ProgressFix, Software, SoftwareList } from '../shared/softwares.ts'
import type { ForYouFeed, ForYouOpen } from '../shared/foryou.ts'
import type { AgentMode, AutoDetail, AutoRunDetail, ConversationDetail, ExplainReply, ExplainRequest, ConversationSummary, GithubRepo, MemoryItem, Optimizer, OptimizerTalkReply, Message, SessionDetail, SleepState, Snapshot, SubagentDetail, Tool } from '../shared/api.ts'
import type { LedgerView } from '../shared/ledger.ts'
import type { AgentKeyCreated, AgentKeysList } from '../shared/agent-keys.ts'
import { forgetThreads } from './ui/thread-keep'
import { applyDraftEvent, syncSnapshot } from './ui/convo/drafts'
import { failureWords, reach } from './plain-failure'

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

let onUnauthorized: (() => void) | null = null

async function call<T>(method: string, url: string, body?: unknown, messageId?: string, signal?: AbortSignal, locale: Lang = getLang(), expectedStatus?: number): Promise<T> {
  const res = await reach(url, {
    method,
    headers: { ...localeHeaders(locale), ...automatedHeaders(), ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(messageId ? { 'Idempotency-Key': messageId } : {}) },
    signal,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    if (res.status === 401 && !url.endsWith('/login')) onUnauthorized?.()
    throw new ApiError(res.status, failureWords(data, res.status))
  }
  if (expectedStatus !== undefined && res.status !== expectedStatus) throw new Error(tr(OM).unconfirmed)
  return data as T
}

async function send<T>(url: string, body: unknown, target?: string): Promise<T> {
  let r = await deliver(url, body, (messageId, signal, locale, originalUrl) => call<any>('POST', originalUrl ?? url, body, messageId, signal, locale))
  if (/\/foryou\/[^/]+\/act(?:\?|$)/.test(url) && r?.messageId) r = await awaitDelivery(r)
  if (r?.status === 'failed' || r?.status === 'uncertain') throw new Error(r.error || tr(OM)[r.status as 'failed' | 'uncertain'])
  return (r?.messageId ? { ok: true, id: r.result?.id ?? r.id ?? target, ...r.result, delivery: r } : r) as T
}

const enc = encodeURIComponent
/** The app's language, for what the server writes for this reader (the stream's texts, its refusals), as GET /api/tips does. */
const inLang = () => `?lang=${getLang()}`
/** A page of a thread older than what the app shows, and whether more is left (server/older.ts). */
export interface OlderPage { messages: Message[]; more: boolean }

export interface FileContent {
  revision?: string
  editable?: boolean
  path: string
  size: number
  binary: boolean
  content: string
  truncated: boolean
  /** The person's own settings file (server/own-files.ts): its names only, every value masked. */
  masked?: boolean
  /** A key of theirs, or a file weevils does not know: its name only, never its content. */
  hidden?: boolean
}

const CREATE_OPTIMIZER_KEY = 'weevils-create-optimizer-id'
let creatingOptimizer: Promise<{ item: Optimizer }> | undefined
function createOptimizer(): Promise<{ item: Optimizer }> {
  if (creatingOptimizer) return creatingOptimizer
  const job = async () => {
    let key: string
    try {
      key = sessionStorage.getItem(CREATE_OPTIMIZER_KEY) || crypto.randomUUID()
      sessionStorage.setItem(CREATE_OPTIMIZER_KEY, key)
    } catch { throw new Error(tr(OM).storageFailed) }
    const result = await call<{ item: Optimizer }>('POST', '/api/optimizers', {}, key, undefined, getLang(), 201)
    if (!result.item || typeof result.item.id !== 'string' || !result.item.id) throw new Error(tr(OM).unconfirmed)
    if (sessionStorage.getItem(CREATE_OPTIMIZER_KEY) === key) sessionStorage.removeItem(CREATE_OPTIMIZER_KEY)
    return result
  }
  creatingOptimizer = job().finally(() => { creatingOptimizer = undefined })
  return creatingOptimizer
}

export const api = {
  connections: (keys = false) => call<import('../shared/connections').Connection[]>('GET', keys ? '/api/connections?keys=1' : '/api/connections'),
  connect: (body: import('../shared/connections').ConnectionRequest) => call<import('../shared/connections').Connection>('POST', '/api/connections', body),
  /** Settings → Version: this weevils' version, the one before, how new ones come (server/updates.ts). */
  updates: () => call<UpdateInfo>('GET', '/api/updates'),
  /** What waits for the next version, on weevils' author's install (server/release-notes.ts). */
  releaseNotes: () => call<import('../shared/release-notes.ts').ReleaseNotes>('GET', '/api/release-notes'),
  setUpdateMode: (mode: UpdateMode) => call<UpdateInfo>('POST', '/api/updates', { mode }),
  /** « Update now », « Go back », or keep / drop the person's own changes that hold updates back: weevils-update runs in
   *  the background, weevils restarts. */
  updateRequest: (what: 'now' | 'previous' | 'keep' | 'drop' | 'mine' | 'rebuild') => call<UpdateInfo>('POST', `/api/updates/${what}`, {}),
  /** « Go back to this version »: a row of the history (its commit), installed by weevils-update --to. */
  updateTo: (head: string) => call<UpdateInfo>('POST', '/api/updates/to', { head }),
  /** « Reapply my changes »: the person's own agent brings back what an update set aside (server/reapply.ts). */
  reapply: () => call<UpdateInfo>('POST', '/api/updates/reapply', {}),
  /** Sleep mode: on before bed, off on wake (the server keeps it, the morning recap follows). */
  setSleep: (on: boolean) => call<SleepState>('POST', '/api/sleep', { on }),
  /** The theme for every device and address of this weevils (server/theme-pref.ts). */
  setTheme: (theme: string) => call<{ theme: string }>('POST', '/api/theme', { theme }),
  thinkLayout: (body: unknown) => call<{revision:number;positions:{id:string;x:number;y:number}[];evidence:string[]}>('POST','/api/think/organise',body),
  think: () => call<import('../shared/think').ThinkBoard>('GET','/api/think'),
  saveThink: (board: import('../shared/think').ThinkBoard) => call<import('../shared/think').ThinkBoard>('PUT','/api/think',board),
  me: () => call<{ authed: boolean; device?: boolean; localClaim?: boolean }>('GET', '/api/me'),
  /** This machine's own browser, opened without the login link, becomes a device (to write to weevboss). */
  claimLocal: () => call<{ ok: true }>('POST', '/api/login/local', {}),
  login: (secret: string) => call<{ ok: true }>('POST', '/api/login', { secret }),
  logout: () => (forgetThreads(), call<{ ok: true }>('POST', '/api/logout', {})),
  foryouFormats: () => call<{ proposal: import('../shared/foryou').ForYouItem | null; examples?: { result?: string; clip?: string; poster?: string } }>('GET', '/api/foryou/formats'),
  snapshot: () => call<Snapshot>('GET', '/api/snapshot'),
  /** The snapshot's version alone: what the live stream announces, polled when the stream stays silent. */
  version: () => call<{ version: number }>('GET', '/api/version'),
  previewTarget: (input: { projectId: string; sessionId?: string; repo?: string }) => call<{ session: import('../shared/api').Session | null }>('GET', `/api/preview/target?${new URLSearchParams(Object.entries(input).filter((entry): entry is [string, string] => typeof entry[1] === 'string'))}`),
  session: (id: string) => call<SessionDetail>('GET', `/api/sessions/${enc(id)}`),
  /** The page of a thread before its oldest message shown (server/older.ts): a session's, or weevboss's (id null). */
  older: (id: string | null, before: Message) =>
    call<OlderPage>('GET', `${id === null ? '/api/main' : `/api/sessions/${enc(id)}`}/older?before=${enc(before.id)}&at=${before.at}`),
  /** Détail d'un sous-agent, d'une étape de workflow ou d'une commande d'arrière-plan (ses derniers pas). */
  subagent: (id: string, subId: string) => call<SubagentDetail>('GET', `/api/sessions/${enc(id)}/subagents/${enc(subId)}`),
  archive: (id: string, archived: boolean) => call<{ ok: true }>('POST', `/api/sessions/${enc(id)}/archive`, { archived }),
  /** A session's own permission choice (null: back to the global one, Your factory > Intelligence > Agents). */
  agentMode: (id: string, mode: AgentMode | null) => call<{ ok: true; ask: boolean }>('POST', `/api/sessions/${enc(id)}/agent-mode`, { mode }),
  send: (id: string, text: string) => send<{ id: string }>(`/api/sessions/${enc(id)}/send`, { text }, id),
  /** Session coupée en plein travail : relancée (--resume + message de reprise), ou laissée. */
  resume: (id: string) => call<{ id: string }>('POST', `/api/sessions/${enc(id)}/resume`, {}),
  dismiss: (id: string) => call<{ ok: true }>('POST', `/api/sessions/${enc(id)}/dismiss`, {}),
  /** A conversation run in a terminal moves into weevils as soon as its turn is over (cancel: no longer). */
  continueHere: (id: string, cancel = false) => call<{ state: 'waiting' | 'here' | 'cancelled' }>('POST', `/api/sessions/${enc(id)}/continue-here`, cancel ? { cancel: true } : {}),
  /** Threads (WEEVILS_THREADS): the weevbook's conversations, one thread whatever engines carried it. */
  threads: (o: { project?: string; q?: string } = {}) => call<import('../shared/threads').ThreadList>('GET', `/api/threads?${new URLSearchParams(Object.entries(o).filter((e): e is [string, string] => typeof e[1] === 'string'))}`),
  thread: (id: string) => call<import('../shared/threads').ThreadView>('GET', `/api/threads/${enc(id)}`),
  /** key: the same message sent twice (a retry) is filed once. */
  threadSend: (id: string, text: string, key: string) => call<{ thread: string; key: string }>('POST', `/api/threads/${enc(id)}/send`, { text, key }),
  threadContinue: (id: string) => call<import('../shared/threads').ThreadView>('POST', `/api/threads/${enc(id)}/continue`, {}),
  /** Relais Codex pendant la limite de Claude : réglage, plan demandé pour une session, décision sur un plan (id « all » : tous). */
  relaySet: (o: { mode?: string; switchAt?: number; tz?: string }) => call<{ ok: true }>('POST', '/api/relay', o),
  relayRequest: (id: string) => call<{ ok: true }>('POST', `/api/sessions/${enc(id)}/relay`, {}),
  relayDecide: (id: string, action: 'go' | 'adjust' | 'wait', text?: string) => call<{ ok: true }>('POST', `/api/relay/plans/${enc(id)}`, { action, text }),
  attach: (id: string, text: string, files: { name: string; type: string; data: string }[]) => send<{ id: string }>(`/api/sessions/${enc(id)}/attach`, { text, files }, id),
  transcribeInfo: () => call<{ enabled: boolean }>('GET', '/api/transcribe'),
  transcribe: (type: string, data: string, lang: string) => call<{ text: string }>('POST', '/api/transcribe', { type, data, lang }),
  /** A secret masked in a conversation (server/secret-redact.ts), for the clipboard only. */
  secret: (id: string) => call<{ value: string }>('GET', `/api/secret/${enc(id)}`),
  key: (id: string, key: string) => call<{ ok: true }>('POST', `/api/sessions/${enc(id)}/key`, { key }),
  create: (body: { projectId: string; repo?: string; tool: Tool; text: string; machineId?: string }) => call<{ id: string }>('POST', '/api/sessions', body),
  main: (text: string) => send<{ id: string }>('/api/main', { text }),
  /** The few words for messages of weevboss's thread folded while you were away (server/thread-digest.ts). */
  mainDigest: (ids: string[]) => call<{ summary: string | null }>('POST', '/api/main/digest', { ids }),
  mainQuoteLine: (id: string) => call<{ line: string | null }>('POST', '/api/main/quote-line', { id }),
  /** A capture from next's camera, kept in the library (server/captures.ts); back comes the message that carries it. */
  capture: (body: { data: string; context: Record<string, unknown>; text: string; to: string; feedback: boolean }) =>
    call<{ id: string; file: string; message: string; note: string; here: boolean }>('POST', '/api/captures', body),
  modelControls: (id: string, engine?: Tool) => call<ModelControls>('GET', id === '__main' ? `/api/main/model-controls${engine ? `?engine=${enc(engine)}` : ''}` : `/api/sessions/${enc(id)}/model-controls`),
  setModelControls: (id: string, value: ModelSelection) => call<ModelControls>('POST', id === '__main' ? '/api/main/model-controls' : `/api/sessions/${enc(id)}/model-controls`, value),
  command: (id: string, command: string) => call<{ ok: true }>('POST', `/api/sessions/${enc(id)}/command`, { command }),
  mainCommand: (command: string) => call<{ ok: true }>('POST', '/api/main/command', { command }),
  githubRepos: (fresh = false) => call<{ repos: GithubRepo[] }>('GET', `/api/github/repos${fresh ? '?fresh' : ''}`),
  pinRepo: (repo: string, pinned: boolean) => call<{ ok: true }>('POST', '/api/github/pin', { repo, pinned }),
  newRepo: (name: string, description: string) => call<{ name: string }>('POST', '/api/github/repos', { name, description }),
  devil: (text: string) => call<{ id: string }>('POST', '/api/devil', { text }),
  setupWelcome: (device: Device, fromConnections = false) => call<{ ok: true; mid?: string }>('POST', '/api/setup/welcome', { device, fromConnections }),
  /** weevboss on another connected engine (its model picker's engine row, src/ui/model-controls.tsx BossEnginePicker). */
  setupProvider: (tool: 'claude' | 'codex', device: Device) => call<AskResult>('POST', '/api/setup/provider', { tool, device }),
  /** again: sign in once more (a session found its agent signed out), even when a login is on file. */
  setupAsk: (brick: Brick, device: Device, again = false) => call<AskResult>('POST', '/api/setup/ask', again ? { brick, device, again } : { brick, device }),
  setupApply: (brick: Brick, values: Record<string, string>) => call<{ ok: true }>('POST', '/api/setup/apply', { brick, values }),
  /** Un secret demandé par un agent ([[setup:key:NOM]]) : la valeur part au serveur, rien ne revient. */
  setupKey: (name: string, value: string) => call<{ ok: true; said?: string }>('POST', '/api/setup/key', { name, value }),
  /** The same secret, before any field: found on the machine, a sign-in by link, or the field as the last resort. */
  setupKeyAsk: (name: string) => call<KeyAsk>('POST', '/api/setup/key/ask', { name }),
  setupDone: (brick: Brick) => call<{ ok: true }>('POST', '/api/setup/done', { brick }),
  /** A link in weevboss's words (/#do=…): GitHub's sign-in, the server setup, « later », the recovery code. */
  /** said: the line it made weevils write, or the one already there it points at (a link tapped again). */
  setupDo: (action: string, device: Device) => call<{ ok: true; said?: string }>('POST', '/api/setup/do', { action, device }),
  /** The onboarding's sync line: how many of this machine's conversations are on the person's GitHub. */
  setupSync: () => call<{ state: 'off' | 'running' | 'done'; synced: number; total: number; kept?: boolean }>('GET', '/api/setup/sync'),
  /** « Pick conversations »: this machine's conversations (title, folder, date), what is kept; the ones ticked kept. */
  setupConvs: () => call<{ items: { key: string; title: string; project: string; at: number; tool: string }[]; kept: 'all' | 'since' | 'pick' | null; picked: string[] }>('GET', '/api/setup/convs'),
  setupConvsKeep: (keys: string[]) => call<{ ok: true; said?: string }>('POST', '/api/setup/convs', { keys }),
  setupLink: () => call<{ link: string }>('GET', '/api/setup/link'),
  /** The onboarding lab (a builder's dev tool, server/lab.ts): its remarks, a remark, undo / keep / start over. */
  lab: () => call<LabState>('GET', '/api/lab'),
  labRemark: (text: string, context: string[], files?: { name: string; type: string; data: string }[]) => call<{ ok: true; id: string }>('POST', '/api/lab/remark', { text, context, files }),
  labDo: (kind: 'undo' | 'keep' | 'reset', id?: string) => call<{ ok: true }>('POST', `/api/lab/${kind}`, id ? { id } : {}),
  bringLink: () => call<{ code: string }>('POST', '/api/bring/link'),
  bringView: () => call<BringView>('GET', '/api/bring'),
  bring: (source: string, key: string) => call<{ ok: boolean }>('POST', '/api/bring', { source, key }),
  voiceChunk: (id: string, seq: number, type: string, data: string) => call<{ ok: true }>('POST', '/api/voice/chunk', { id, seq, type, data }, undefined, AbortSignal.timeout(30_000)),
  voiceFinish: (id: string, lang: string, expectedChunks?: number) => call<{ text: string }>('POST', '/api/voice/finish', { id, lang, expectedChunks }, undefined, AbortSignal.timeout(180_000)),
  shortcut: (fresh: boolean) => call<{ token: string; url: string }>(fresh ? 'POST' : 'GET', '/api/voice/shortcut', fresh ? {} : undefined),
  voices: () => call<{ enabled: boolean; voices: { id: string; name: string; gender?: string }[]; current?: string }>('GET', '/api/voices'),
  setVoice: (id: string) => call<{ ok: true }>('POST', '/api/voices', { id }),
  mainAttach: (text: string, files: { name: string; type: string; data: string }[]) => send<{ id: string }>('/api/main/attach', { text, files }),
  memory: () => call<{ items: MemoryItem[] }>('GET', '/api/memory'),
  ledger: () => call<LedgerView>('GET', '/api/boss/ledger'),
  /** The monthly money cap, dollars (fast mode, GPU pods, extra usage): only the person sets it. */
  moneyCap: () => call<{ capUsd: number; spentUsd: number }>('GET', '/api/money-cap'),
  setMoneyCap: (capUsd: number) => call<{ capUsd: number; spentUsd: number }>('POST', '/api/money-cap', { capUsd }),
  askAction: (id: string, action: 'done' | 'drop' | 'open') => call<{ ask: unknown }>('POST', `/api/boss/asks/${enc(id)}`, { action }),
  addMemory: (text: string) => call<{ item: MemoryItem }>('POST', '/api/memory', { text }),
  editMemory: (id: string, text: string) => call<{ item: MemoryItem }>('PUT', `/api/memory/${enc(id)}`, { text }),
  deleteMemory: (id: string) => call<{ ok: true }>('DELETE', `/api/memory/${enc(id)}`),
  // Agent keys (docs/agents.md): listed without secrets; the key itself comes back once, from its creation.
  agentKeys: () => call<AgentKeysList>('GET', '/api/agent-keys'),
  createAgentKey: (name: string) => call<AgentKeyCreated>('POST', '/api/agent-keys', { name }),
  revokeAgentKey: (id: string) => call<{ revoked: true }>('DELETE', `/api/agent-keys/${enc(id)}`),
  /** « Pour toi » (shared/foryou.ts) : le flux, puis ce qu'on y fait. */
  foryou: () => call<ForYouFeed>('GET', `/api/foryou${inLang()}`),
  /** Posts kept as history, older than `before` (ms), a page at a time. */
  foryouOlder: (before: number) => call<{ items: import('../shared/foryou').ForYouItem[]; more: boolean }>('GET', `/api/foryou/older?before=${before}${inLang().replace('?', '&')}`),
  foryouSeen: (ids: string[]) => call<{ ok: true }>('POST', '/api/foryou/seen', { ids }),
  /** A result seen where it lives (shared/results.ts): its session's conversation opened, or its page opened. */
  resultsSeen: (about: { session?: string; page?: string }) => call<{ ok: true }>('POST', '/api/results/seen', about),
  foryouDismiss: (id: string, eventId?: string) => call<{ ok: true }>('POST', `/api/foryou/${enc(id)}/dismiss`, { eventId }),
  foryouAct: (id: string, action: string, card?: string, eventId?: string) => send<{ ok: true; open?: ForYouOpen; intentId?: string; existing?: boolean }>(`/api/foryou/${enc(id)}/act${inLang()}`, { action, card, eventId }),
  /** The person's answer to one decision of a « decisions » post: the ids of what was tapped or ticked. */
  /** A proposal page (shared/proposal.ts): read; the ticked items sent; an item explained, or a follow-up under it. */
  proposal: (slug: string) => call<import('../shared/proposal').ProposalView>('GET', `/api/pages/${enc(slug)}/proposal`),
  proposalSend: (slug: string, items: string[]) => call<import('../shared/proposal').ProposalView>('POST', `/api/pages/${enc(slug)}/proposal/send`, { items }),
  proposalExplain: (slug: string, item: string, text?: string) => call<{ talk: string }>('POST', `/api/pages/${enc(slug)}/proposal/explain`, text ? { item, text } : { item }),
  foryouDecide: (id: string, decision: string, choices: string[]) => call<{ ok: true }>('POST', `/api/foryou/${enc(id)}/decide${inLang()}`, { decision, choices }),
  /** Talks (shared/talks.ts): a talk whole, a line said in it (the team's answer comes back with it), wrapped up, set aside. */
  talk: (id: string) => call<import('../shared/talks').Talk>('GET', `/api/talks/${enc(id)}${inLang()}`),
  talkOpen: (id: string) => call<import('../shared/talks').Talk>('POST', `/api/talks/${enc(id)}/open${inLang()}`, {}),
  talkSay: (id: string, say: import('../shared/talks').TalkSay) => call<import('../shared/talks').Talk>('POST', `/api/talks/${enc(id)}/say${inLang()}`, say),
  talkSettle: (id: string) => call<import('../shared/talks').Talk>('POST', `/api/talks/${enc(id)}/settle${inLang()}`, {}),
  talkAct: (id: string, act: import('../shared/talks').TalkAct) => call<import('../shared/talks').Talk>('POST', `/api/talks/${enc(id)}/act${inLang()}`, act),
  talkLater: (id: string) => call<{ ok: true }>('POST', `/api/talks/${enc(id)}/later${inLang()}`, {}),
  /** The person's mental age, for every talk; and one talk told at an age (written now when not kept yet). */
  talkAge: (age: number) => call<import('../shared/talks').TalkAge>('POST', '/api/talks/age', { age }),
  talkTelling: (id: string, age: number) => call<import('../shared/talks').TalkTelling>('POST', `/api/talks/${enc(id)}/telling${inLang()}`, { age }),
  /** The person is about to write in this talk (its field took the focus): the answer's model may be started ahead. */
  talkWarm: (id: string) => call<{ ok: true }>('POST', `/api/talks/${enc(id)}/warm`, {}),
  foryouReply: (id: string, text: string) => send<{ ok: true }>(`/api/foryou/${enc(id)}/reply${inLang()}`, { text }),
  foryouMore: (id: string) => call<{ text: string }>('POST', `/api/foryou/${enc(id)}/more${inLang()}`, {}),
  deleteAutomation: (id: string) => call<{ ok: true; running: boolean }>('DELETE', `/api/auto/${enc(id)}`),
  /** A page deleted from its own screen: unpublished and out of the pages band, nothing of the person's erased. */
  deletePage: (slug: string) => call<{ ok: true }>('DELETE', `/api/pages/${enc(slug)}`),
  createOptimizer,
  /** rev : la version à l'écran (le serveur refuse, 409, si la tâche a été réécrite depuis). */
  acceptOptimizer: (id: string, rev?: number) => call<{ ok: true }>('POST', `/api/optimizers/${enc(id)}/accept`, rev === undefined ? {} : { rev }),
  /** Une question sur une tâche (écrite ou dite) : la réponse, la tâche réécrite. tz : où se lisent les heures dites. */
  talkOptimizer: (id: string, text: string) => call<OptimizerTalkReply>('POST', `/api/optimizers/${enc(id)}/talk`, { text, tz: Intl.DateTimeFormat().resolvedOptions().timeZone }),
  refuseOptimizer: (id: string) => call<{ ok: true }>('POST', `/api/optimizers/${enc(id)}/refuse`, {}),
  toggleH24: (id: string) => call<{ ok: true }>('POST', `/api/h24/${enc(id)}/toggle`, {}),
  /** Une automatisation (tâche, timer, job) : ses passages, le plus récent en premier. */
  auto: (id: string) => call<AutoDetail>('GET', `/api/auto/${enc(id)}`),
  /** Ce qu'un passage (fini à `at`) a fait et produit. */
  autoRun: (id: string, at: number) => call<AutoRunDetail>('GET', `/api/auto/${enc(id)}/runs/${at}`),
  /** L'adresse d'une capture produite par une automatisation (pour <img src>). */
  autoBlob: (id: string, path: string) => `/api/auto/${enc(id)}/blob?path=${enc(path)}`,
  pauseOptimizer: (id: string, paused: boolean) => call<{ ok: boolean }>('POST', `/api/optimizers/${enc(id)}/pause`, { paused }),
  /** Maintenant, dès que la machine est libre. */
  runOptimizer: (id: string) => call<{ ok: boolean }>('POST', `/api/optimizers/${enc(id)}/run`, {}),
  /** The trigger without a model: « when I sleep », and whether it stops on wake. */
  autoTrigger: (id: string, t: { onSleep?: boolean; stopOnWake?: boolean }) => call<{ item: Optimizer }>('POST', `/api/optimizers/${enc(id)}/trigger`, t),
  conversations: (opts: { project?: string; q?: string }) => call<{ conversations: ConversationSummary[] }>('GET', `/api/conversations?${new URLSearchParams(opts)}`),
  conversation: (id: string) => call<ConversationDetail>('GET', `/api/conversations/${enc(id)}`),
  classify: (id: string, target: { projectId?: string }) => call<{ ok: true }>('POST', `/api/conversations/${enc(id)}/classify`, target),
  continueConv: (id: string, tool: Tool, text: string) => call<{ id: string }>('POST', `/api/conversations/${enc(id)}/continue`, { tool, text }),
  /** Envoi d'un export avec progression (XHR : fetch ne donne pas l'avancement de l'envoi). */
  importExport: (file: File, onProgress: (p: number) => void) =>
    new Promise<{ added: number; updated: number; total: number }>((resolve, reject) => {
      const x = new XMLHttpRequest()
      x.open('POST', '/api/import')
      x.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total)
      x.onload = () => {
        let d: any = {}
        try {
          d = JSON.parse(x.responseText)
        } catch {
          /* réponse vide */
        }
        if (x.status < 300) resolve(d)
        else reject(new Error(d.error ?? tr(M).failed(x.status)))
      }
      x.onerror = () => reject(new Error(tr(M).uploadInterrupted))
      x.send(file)
    }),
  push: () => call<{ enabled: boolean; publicKey: string; devices: number }>('GET', '/api/push'),
  pushSubscribe: (sub: PushSubscriptionJSON) => call<{ ok: true; devices: number }>('POST', '/api/push/subscribe', sub),
  pushTest: () => call<{ ok: true }>('POST', '/api/push/test', {}),
  repos: (machine: string) => call<{ repos: string[]; mothers?: { id: string; name: string; repos: string[] }[] }>('GET', `/api/repos?machine=${enc(machine)}`),
  files: (repo: string, machine: string) => call<{ files: string[] }>('GET', `/api/repos/${enc(repo)}/files?machine=${enc(machine)}`),
  explain: (body: ExplainRequest) => call<ExplainReply>('POST', '/api/explain', body),
  /** Side talks (server/side-talks.ts): weevboss again, beside its main thread. */
  sideTalkNew: (body: { quote?: string; where?: string; session?: string; explain?: boolean }) => call<{ id: string }>('POST', '/api/side-talks', body),
  sideTalkSay: (id: string, text: string, files?: { name: string; type: string; data: string }[], key?: string, devil?: boolean) => call<{ ok: true }>('POST', `/api/side-talks/${encodeURIComponent(id)}/say`, { text, ...(files?.length ? { files } : {}), ...(key ? { key } : {}), ...(devil ? { devil: true } : {}) }),
  sideTalkClose: (id: string) => call<{ ok: true }>('POST', `/api/side-talks/${encodeURIComponent(id)}/close`, {}),
  /** Stops the answer under way in a side talk (its process ends; its words so far stay, marked stopped). */
  sideTalkStop: (id: string) => call<{ ok: true }>('POST', `/api/side-talks/${encodeURIComponent(id)}/stop`, {}),
  /** Reply suggestions for weevboss's reply `after` (server/reply-suggestions.ts): `off` when this install has them off,
   *  `stale` when that reply is no longer the last word. */
  mainSuggestions: (after: string, signal?: AbortSignal) =>
    call<{ off?: true; stale?: true; after?: string; variant?: 'direct' | 'ranked'; mode?: SuggestMode; items?: { text: string; kind: string }[] }>('GET', `/api/main/suggestions?after=${enc(after)}`, undefined, undefined, signal),
  /** Whether this install offers reply suggestions, and the lens picked from the box's bulb. */
  suggestionMode: () => call<{ on: boolean; mode: SuggestMode }>('GET', '/api/main/suggestions/mode'),
  setSuggestionMode: (mode: SuggestMode) => call<{ on: boolean; mode: SuggestMode }>('POST', '/api/main/suggestions/mode', { mode }),
  /** What the person did with them (never blocks anything: its failure is ignored). */
  mainSuggestionEvent: (e: { after: string; type: 'shown' | 'picked' | 'sent' | 'reworded' | 'free'; variant?: string; items?: string[]; i?: number; text?: string; sent?: string }) =>
    call<{ ok: true }>('POST', '/api/main/suggestions/event', e).catch(() => undefined),
  /** Stops weevboss's turn under way (the same as Escape in its terminal). */
  mainStop: () => call<{ ok: true; stopped: boolean; already?: boolean }>('POST', '/api/main/stop', {}),
  infra: (machine: string) => call<InfraDetail>('GET', `/api/infra?machine=${enc(machine)}`),
  /** A fresh one-time line that plugs a machine of yours back in, pasted on it (server/your-factory.ts). */
  rejoin: (machine: string) => call<{ line: string }>('POST', '/api/factory/rejoin', { machine }),
  /** How every machine's agents work: on their own, or asking first (Settings › Agents). */
  /** The engine weevboss runs on (server/boss-engine.ts): only one the person connected (409 otherwise). */
  bossEngine: (engine: 'claude' | 'codex') => call<{ ok: true; engine: 'claude' | 'codex' }>('POST', '/api/boss/engine', { engine }),
  agentsAsk: (ask: boolean) => call<{ ok: true }>('POST', '/api/factory/agents', { ask }),
  /** The person's time zone (server/user-time.ts): this device's, told at each visit, or one picked in Settings (null: back to the device's). */
  timeZone: (o: { device?: string; chosen?: string | null }) => call<import('./time-zone').TzState>('POST', '/api/prefs/tz', o),
  timeZoneState: () => call<import('./time-zone').TzState>('GET', '/api/prefs/tz'),
  fs: (machine: string, path: string) => call<FsListing>('GET', `/api/fs?machine=${enc(machine)}&path=${enc(path)}`),
  fsFile: (machine: string, path: string) => call<FileContent>('GET', `/api/fs/file?machine=${enc(machine)}&path=${enc(path)}`),
  /** The person's own files, from their column (server/own-files.ts): their config folder and their layer. */
  ownFiles: () => call<{ files: string[] }>('GET', '/api/me/files'),
  /** The same folder as the person reads it (« Your setup »): plain facts, never a file name or a value. */
  ownOverview: () => call<{ memory: number; guard: number; keys: string[]; files: number; code?: boolean }>('GET', '/api/me/overview'),
  ownFile: (path: string) => call<FileContent>('GET', `/api/me/file?path=${enc(path)}`),
  usage: () => call<UsageInfo>('GET', '/api/usage'),
  usageToday: () => call<UsageToday>('GET', '/api/usage/today'),
  usageRate: () => call<TokenRate>('GET', '/api/usage/rate'),
  usageSpend: () => call<SpendSummary>('GET', '/api/usage/spend'),
  saveFile: (repo: string, path: string, machine: string, content: string, revision: string) => call<FileContent>('PUT', `/api/repos/${enc(repo)}/file?path=${enc(path)}&machine=${enc(machine)}`, { content, revision }),
  file: (repo: string, path: string, machine: string) => call<FileContent>('GET', `/api/repos/${enc(repo)}/file?path=${enc(path)}&machine=${enc(machine)}`),
  softwares: () => call<SoftwareList>('GET', '/api/softwares'),
  software: (id: string) => call<Software>('GET', `/api/softwares/${enc(id)}`),
  openSoftware: (id: string) => call<Software>('POST', `/api/softwares/${enc(id)}/open`, {}),
  stopSoftware: (id: string) => call<Software>('POST', `/api/softwares/${enc(id)}/stop`, {}),
  fixProgress: (id: string, fix: ProgressFix) => call<Software>('POST', `/api/softwares/${enc(id)}/progress`, fix),
}

/** Capture d'écran d'un logiciel (la version dans l'adresse : une nouvelle capture n'est jamais masquée par le cache). */
export const softwareShot = (id: string, shot: number) => `/api/softwares/${enc(id)}/shot?v=${shot}`

/** Connexion + instantané tenu à jour par le flux SSE (le serveur annonce une version, on recharge). */
export function useLive() {
  const [authed, setAuthed] = useState<boolean | null>(null)
  const [snap, setSnap] = useState<Snapshot | null>(null)
  const [offline, setOffline] = useState(false)
  const loader = useRef<() => void>(() => undefined)

  useEffect(() => {
    onUnauthorized = () => setAuthed(false)
    // Lien de connexion « #k=<code> » (QR code) : on se connecte puis on efface le code de l'adresse.
    const m = /#k=([\w-]+)/.exec(location.hash)
    const start = m
      ? (history.replaceState(null, '', location.pathname), api.login(m[1]).then(() => ({ authed: true }), () => api.me()))
      : api.me().then(async (r) => {
        // A browser on this machine without a device yet (the server says it may claim one): claim it, then ask again.
        // Without it the login screen asks for the access code, as on a phone.
        if (r.device === false && r.localClaim && !automatedBrowser()) {
          const claimed = await api.claimLocal().then(() => true, () => false)
          if (claimed) return api.me()
        }
        return r
      })
    start.then((r) => setAuthed(r.authed)).catch(() => setOffline(true))
    return () => {
      onUnauthorized = null
    }
  }, [])

  useEffect(() => {
    if (!authed) return
    let stopped = false
    let inflight = false
    let wanted = 0
    let have = 0
    const load = async () => {
      if (inflight) return
      inflight = true
      const requestedLang = getLang()
      try {
        const s = await api.snapshot()
        noteOwnHosts(s.config)
        if (stopped || requestedLang !== getLang()) return
        have = s.version
        // The greeting of an empty weevboss thread comes in the server's language: shown in the app's.
        s.main = s.main.map((m) => (m.id === 'hello' ? { ...m, text: tr(M).hello } : m))
        if (!stopped) {
          syncSnapshot(s)
          setSnap(s)
          setOffline(false)
        }
      } catch (e) {
        if (!(e instanceof ApiError)) setOffline(true)
      } finally {
        inflight = false
        if ((wanted > have || requestedLang !== getLang()) && !stopped) void load()
      }
    }
    const loadWanted = () => { if (wanted > have) void load() }
    loader.current = () => void load()
    void load()
    const unsubscribeLang = subscribeLang(() => void load())
    // The server says « version » on every change and every 25 s. A link that doesn't carry server-sent events
    // (a Cloudflare quick tunnel, some proxies) cuts the stream or holds it back: then the version is asked for
    // every few seconds, as long as the stream stays silent. Offline only when the server itself doesn't answer.
    let heard = Date.now()
    let checking = false
    let es: EventSource | null = null
    let opened = 0
    const check = async () => {
      if (checking || stopped) return
      checking = true
      try {
        wanted = Math.max(wanted, (await api.version()).version)
        setOffline(false)
        if (wanted > have) whenDrawn(loadWanted)
      } catch (e) {
        if (!(e instanceof ApiError)) setOffline(true)
      } finally {
        checking = false
      }
    }
    const listen = () => {
      opened = Date.now()
      // d=1: the words being written come as deltas (src/ui/convo/drafts.ts), and their growth alone sends no version
      // (an older server ignores it and pings as before).
      es = new EventSource('/api/events?d=1')
      es.addEventListener('version', (e) => {
        heard = Date.now()
        wanted = Number((e as MessageEvent).data)
        // Fetched when the screen draws again: a window nobody sees fetches and renders nothing (ui/on-screen.ts).
        if (wanted > have) whenDrawn(loadWanted)
      })
      es.addEventListener('draft', (e) => {
        heard = Date.now()
        applyDraftEvent(String((e as MessageEvent).data))
      })
      es.onerror = () => void check()
      es.onopen = () => {
        heard = Date.now()
        setOffline(false)
        void load()
      }
    }
    listen()
    const SILENT = 35_000
    const poll = setInterval(() => {
      if (stopped || document.visibilityState !== 'visible') return
      // A stream refused outright is not retried by the browser: opened again now and then.
      if (es?.readyState === 2 && Date.now() - opened > 30_000) { es.close(); listen() }
      if (Date.now() - heard > SILENT) void check()
    }, 3000)
    const onVisible = () => document.visibilityState === 'visible' && void load()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      stopped = true
      clearInterval(poll)
      es?.close()
      unsubscribeLang()
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [authed])

  const refresh = useCallback(() => loader.current(), [])
  return { authed, setAuthed, snap, offline, refresh }
}
