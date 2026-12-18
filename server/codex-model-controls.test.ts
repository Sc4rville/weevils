// « Model and reasoning » for a ChatGPT (Codex) session running in a terminal pane (server/core.ts modelControls),
// reported by a user on 7 Dec 2026: Claude sessions offered a model and an effort there, a Codex session only « This
// session does not currently provide a verifiable model control. » with « Try again ». The models now come from Codex's
// own catalog for the account (models_cache.json), the choice is typed between turns as Codex's own session-only
// command (« /model <model> --reasoning=<effort> »), never during a turn, never as a message, and it holds once Codex
// says it changed. weevboss on Codex gets the same control, and its next launch keeps the person's choice (D-17 is only
// the default). tmux is simulated, the screen is read for real.
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.hoisted(() => { process.env.WEEVILS_ORCHESTRATOR = '1'; process.env.WEEVILS_BOSS_TURNS = '0' })
const mux = vi.hoisted(() => ({
  sendText: vi.fn(async (_name: string, _text: string, _submit?: string, _how?: string) => {}),
  sendKey: vi.fn(async (_name: string, _key: string) => {}),
  capture: vi.fn(async (_name: string) => ''),
  spawnWv: vi.fn(async (..._args: unknown[]) => {}),
  killWv: vi.fn(async (_name: string) => {}),
  listWv: vi.fn(async () => [] as unknown[]),
  setOpt: vi.fn(async (..._args: unknown[]) => {}),
}))
vi.mock('./mux.ts', async (orig) => ({ ...(await orig<typeof import('./mux.ts')>()), ...mux }))
vi.mock('./voicepipe.ts', () => ({ keepWarm() {}, warmCues() {} }))
vi.mock('./fast.ts', () => ({ setCartesiaVoice() {} }))
vi.mock('./titles.ts', async (orig) => ({ ...(await orig<typeof import('./titles.ts')>()), llmTitles: async () => [] }))

const { Weevils } = await import('./core.ts')
const { CODEX_DIR, DATA_DIR, HOME } = await import('./config.ts')
const { setLang } = await import('./i18n.ts')
type Transcript = import('./transcripts.ts').Transcript

const NOW = Date.parse('2026-12-09T08:00:00Z')
const PANE = 'wv-demo-cx1234'
const cwd = path.join(HOME, 'projects', 'demo')
fs.mkdirSync(cwd, { recursive: true })
const CATALOG = path.join(path.dirname(CODEX_DIR), 'models_cache.json')
const levels = (...e: string[]) => e.map((effort) => ({ effort, description: effort }))
// The shape Codex writes (models_cache.json, Codex 0.167), names made up.
const MODELS = [
  { slug: 'gpt-new-sol', display_name: 'GPT-New-Sol', visibility: 'list', priority: 1, default_reasoning_level: 'low', supported_reasoning_levels: levels('low', 'medium', 'high', 'xhigh', 'max', 'ultra') },
  { slug: 'gpt-mini', display_name: 'GPT-Mini', visibility: 'list', priority: 9, default_reasoning_level: 'medium', supported_reasoning_levels: levels('low', 'medium') },
  { slug: 'gpt-hidden', display_name: 'Hidden', visibility: 'hide', priority: 0, supported_reasoning_levels: levels('high') },
  { slug: 'gpt-old', display_name: 'Old', visibility: 'hide', priority: 2, upgrade: { model: 'gpt-new-sol' }, supported_reasoning_levels: levels('high') },
]
/** Codex's screen between turns, with what it printed last above its input box. */
const codexScreen = (said: string, status = 'GPT-Mini medium') =>
  ['  >_ OpenAI Codex (v0.167.0)', '     ~/projects/demo', '', said, '', '› Ask Codex to do anything', '', `  ${status} · ~/projects/demo`, '  ← for agents · ? for shortcuts'].join('\n')

let w: InstanceType<typeof Weevils>
let t: Transcript
const transcript = (over: Partial<Transcript> = {}): Transcript => ({
  id: 'cx1', tool: 'codex', file: '/nowhere/cx1.jsonl', cwd, openedAt: NOW - 600_000, lastActivityAt: NOW - 60_000, workStartedAt: null,
  phase: 'idle', model: 'gpt-mini', effort: 'medium', messages: [{ id: 'm0', role: 'user', text: 'refais le panier', at: NOW - 600_000 }],
  subagents: [], offset: 0, partial: '', queued: [], ...over,
} as Transcript)
const typed = () => mux.sendText.mock.calls.map((c) => c[1])
async function run<T>(p: Promise<T>): Promise<T | Error> {
  const out = p.catch((e: Error) => e)
  await vi.advanceTimersByTimeAsync(10_000)
  return out
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW })
  for (const f of Object.values(mux)) f.mockReset()
  mux.capture.mockResolvedValue(codexScreen(''))
  mux.listWv.mockResolvedValue([])
  fs.rmSync(path.join(DATA_DIR, 'state.json'), { force: true })
  fs.mkdirSync(path.dirname(CATALOG), { recursive: true })
  fs.writeFileSync(CATALOG, JSON.stringify({ fetched_at: '2026-12-09T05:00:00Z', models: MODELS }))
  setLang('en', true)
  w = new Weevils()
  t = transcript()
  w.store.byFile.set(t.file, t)
  w.panes = [{ name: PANE, tool: 'codex', sessionId: 'cx1', title: 't', cwd, createdAt: NOW - 600_000 }]
})
afterEach(() => {
  fs.rmSync(CATALOG, { force: true })
  vi.clearAllTimers()
  vi.useRealTimers()
})

describe('a Codex session in a terminal: the same model and reasoning choice as a Claude session', () => {
  it('offers the models and efforts of the account’s own Codex catalog, with what the session runs now', async () => {
    const c = await w.modelControls('cx1')
    expect(c.tool).toBe('codex')
    expect(c.models.map((m) => m.id)).toEqual(['gpt-new-sol', 'gpt-mini'])
    expect(c.models[0]).toMatchObject({ label: 'GPT-New-Sol', efforts: ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'], defaultEffort: 'low' })
    expect(c.selected).toEqual({ model: 'gpt-mini', effort: 'medium' })
    expect(c.note).toBeUndefined()
  })

  it('between turns: typed as Codex’s own session-only command, confirmed from its screen, read by the header until its rollout shows it', async () => {
    mux.sendText.mockImplementation(async () => { mux.capture.mockResolvedValue(codexScreen('• Model changed to gpt-new-sol high for this session only')) })
    const c = await run(w.modelControls('cx1', { model: 'gpt-new-sol', effort: 'high' }))
    expect(c).not.toBeInstanceOf(Error)
    expect(typed()).toEqual(['/model gpt-new-sol --reasoning=high'])
    expect((c as { selected: unknown }).selected).toEqual({ model: 'gpt-new-sol', effort: 'high' })
    expect(w.snapshot().sessions.find((s) => s.id === 'cx1')?.settings).toMatchObject({ model: 'gpt-new-sol', effort: 'high' })
    // Its next turn shows it in the rollout: the transcript speaks again.
    t.model = 'gpt-new-sol'; t.effort = 'high'
    expect((await w.modelControls('cx1')).selected).toEqual({ model: 'gpt-new-sol', effort: 'high' })
    t.model = 'gpt-mini'; t.effort = 'low'
    expect((await w.modelControls('cx1')).selected).toEqual({ model: 'gpt-mini', effort: 'low' })
  })

  it('during a turn: nothing typed; the choice waits and goes in before its next message', async () => {
    w.panes[0].screenWorking = true
    const c = await run(w.modelControls('cx1', { model: 'gpt-new-sol', effort: 'xhigh' }))
    expect(typed()).toEqual([])
    expect((c as { selected: unknown }).selected).toEqual({ model: 'gpt-new-sol', effort: 'xhigh' })
    expect(w.snapshot().sessions.find((s) => s.id === 'cx1')?.settings).toMatchObject({ model: 'gpt-new-sol', effort: 'xhigh' })
    w.panes[0].screenWorking = false
    mux.sendText.mockImplementation(async (_p, text) => { if (text.startsWith('/model')) mux.capture.mockResolvedValue(codexScreen('• Model changed to gpt-new-sol xhigh for this session only')) })
    await run((w as unknown as { applyModelWish(id: string): Promise<unknown> }).applyModelWish('cx1'))
    expect(typed()).toEqual(['/model gpt-new-sol --reasoning=xhigh'])
  })

  it('Codex refuses it (an older Codex): the choice falls back to what runs, and the app hears it could not be confirmed', async () => {
    mux.sendText.mockImplementation(async () => { mux.capture.mockResolvedValue(codexScreen("■ Unexpected argument '--reasoning=high'.")) })
    const c = await run(w.modelControls('cx1', { model: 'gpt-new-sol', effort: 'high' }))
    expect(c).toBeInstanceOf(Error)
    expect((c as Error).message).toMatch(/could not be confirmed/)
    expect((await w.modelControls('cx1')).selected).toEqual({ model: 'gpt-mini', effort: 'medium' })
  })

  it('a model or an effort outside the catalog is refused, nothing typed', async () => {
    expect(await run(w.modelControls('cx1', { model: 'gpt-hidden', effort: 'high' }))).toBeInstanceOf(Error)
    expect(await run(w.modelControls('cx1', { model: 'gpt-mini', effort: 'max' }))).toBeInstanceOf(Error)
    expect(await run(w.modelControls('cx1', { model: 'gpt-mini; rm -rf', effort: 'low' }))).toBeInstanceOf(Error)
    expect(typed()).toEqual([])
  })

  it('no catalog on the machine: a plain sentence, no dead end', async () => {
    fs.rmSync(CATALOG, { force: true })
    const c = await w.modelControls('cx1')
    expect(c.models).toEqual([])
    expect(c.note).toMatch(/list of models/)
    expect(c.selected).toEqual({ model: 'gpt-mini', effort: 'medium' })
  })
})

describe('weevboss on Codex: the same control, and the person’s choice holds', () => {
  const fakeRelay = () => ({
    bossTool: () => 'codex', executionTool: () => null, bossOn: () => true, episode: () => undefined,
    boss: { pane: PANE, sessionId: 'cx1', since: NOW - 600_000 } as { pane?: string; sessionId?: string; since: number } | undefined,
    setBoss(b: { pane?: string; sessionId?: string; since: number }) { this.boss = b },
    takeBossBack: () => undefined, peekBossBack: () => undefined, retryAt: () => NOW + 60_000, relayOf: () => undefined,
    relayedBy: () => undefined, covers: () => false, holds: () => false, view: () => ({ mode: 'auto', codex: true, switchAt: 97, plans: [] }),
  })

  it('its « Model and reasoning » lists Codex’s catalog and switches its pane between turns', async () => {
    w.relay = fakeRelay() as never
    w.panes[0].name = PANE
    const c = await w.modelControls('__main')
    expect(c).toMatchObject({ tool: 'codex', selected: { model: 'gpt-mini', effort: 'medium' } })
    mux.sendText.mockImplementation(async () => { mux.capture.mockResolvedValue(codexScreen('• Model changed to gpt-mini low for this session only')) })
    const after = await run(w.modelControls('__main', { model: 'gpt-mini', effort: 'low' }))
    expect(after).not.toBeInstanceOf(Error)
    expect(typed()).toEqual(['/model gpt-mini --reasoning=low'])
  })

  it('its next Codex launch keeps the person’s choice instead of the strongest model at high (D-17 is the default only)', async () => {
    const relay = fakeRelay()
    w.relay = relay as never
    mux.sendText.mockImplementation(async () => { mux.capture.mockResolvedValue(codexScreen('• Model changed to gpt-mini low for this session only')) })
    await run(w.modelControls('__main', { model: 'gpt-mini', effort: 'low' }))
    // The pane is gone: the next turn launches Codex again, resuming the same conversation.
    w.panes = []
    relay.boss = { sessionId: 'cx1', since: NOW - 600_000 }
    mux.sendText.mockReset()
    w = Object.assign(new Weevils(), {})
    w.store.byFile.set(t.file, t)
    w.relay = relay as never
    await run(w.sendMain('où en est le panier ?'))
    const command = (mux.spawnWv.mock.calls.at(-1) as unknown[] | undefined)?.[4] as string[] | undefined
    expect(command?.join(' ')).toContain('-m gpt-mini -c model_reasoning_effort="low"')
    expect(command?.join(' ')).not.toContain('gpt-new-sol')
  })
})

it('weevboss native controls work before its rollout is loaded, keep a verified choice and read the mode after restart', async()=>{
 const native=w as any
 native.relay={bossTool:()=> 'codex',executionTool:()=> 'codex',bossOn:()=>true,boss:{sessionId:'native-boss',since:NOW-1000}}
 native.codexBridge={can:()=>true,modelControls:vi.fn(async(_id:string,sel?:any)=>({threadId:'native-boss',tool:'codex',models:[{id:'gpt-new-sol',label:'Strong',efforts:['medium','high','xhigh']}],selected:sel??{model:'gpt-new-sol',effort:'high'},active:true,appliesTo:'next-turn'}))}
 const controls=await w.modelControls('__main',{model:'gpt-new-sol',effort:'medium',reasoningMode:'adaptive'})
 expect(controls.reasoningMode).toBe('adaptive')
 expect(native.bossCodexChoice).toEqual({model:'gpt-new-sol',effort:'medium'})
 expect(native.codexBridge.modelControls).toHaveBeenLastCalledWith('native-boss',{model:'gpt-new-sol',effort:'medium'})
 const restarted=new Weevils() as any
 expect(restarted.bossReasoningMode).toBe('adaptive')
 expect(restarted.codexPolicy('Deep analysis')).toMatchObject({model:'gpt-new-sol',effort:'xhigh',source:'adaptive'})
})

it('serializes main settings behind an in-flight adaptive preparation; a later manual choice wins', async()=>{
 const native=w as any
 let release!:()=>void
 const pending=new Promise<void>(r=>release=r)
 const prepare=native.bossSerial(async()=>{await pending;return 'prepared'})
 const pick=w.modelControls('__main',{model:'gpt-new-sol',effort:'high'})
 native.relay={bossTool:()=> 'codex',executionTool:()=> 'codex',bossOn:()=>true,boss:undefined}
 release();await prepare;await pick
 expect(native.bossReasoningMode).toBe('manual')
 expect(native.codexPolicy('Hello')).toMatchObject({effort:'high',source:'manual'})
})

it('ledger evidence comes from the exact native input and stops at the following input',async()=>{
 t.messages=[{id:'current',role:'user',text:'Fix the checkout',at:NOW},{id:'accepted',role:'assistant',text:'Accepted for delivery; completion is unverified.',at:NOW+1000},{id:'next',role:'user',text:'A different task',at:NOW+2000},{id:'unrelated',role:'assistant',text:'That other task is finished.',at:NOW+3000}]
 const read=(w.ledger as any).host.turnRead('cx1','Fix the checkout',NOW)
 const {codexEntryId}=await import('./boss-view.ts')
 expect(read.src).toBe(codexEntryId('cx1','current'))
 expect(read.reply).toBe('Accepted for delivery; completion is unverified.')
 expect(read.reply).not.toContain('finished')
 expect((w.ledger as any).host.turnRead('cx1','An unknown input',NOW)).toEqual({reply:'',actions:[]})
})

it('an unavailable saved model stays visible instead of displaying a silent fallback',async()=>{
 const native=w as any
 native.relay={bossTool:()=> 'codex',executionTool:()=> 'codex',bossOn:()=>true,boss:undefined}
 native.bossCodexChoice={model:'retired-choice',effort:'high'}
 native.bossReasoningMode='manual'
 expect(await w.modelControls('__main')).toMatchObject({selected:{model:'retired-choice',effort:'high'},reasoningMode:'manual'})
 expect(native.codexPolicy('Hi')).toMatchObject({model:'retired-choice',supported:false})
 expect(mux.spawnWv).not.toHaveBeenCalled()
})
