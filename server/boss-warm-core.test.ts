// weevboss's turn started ahead (server/boss-warm.ts) inside weevilsd: started between messages, taken by the next
// message from the user, replaced when the flags changed, never by a wake-up.
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const pump = vi.hoisted(() => ({ call: vi.fn(async () => ({})), alive: true }))
const panes = vi.hoisted(() => ({ kill: vi.fn(async (_name: string) => {}) }))
vi.mock('./mux.ts', async (orig) => ({ ...await orig<typeof import('./mux.ts')>(), killWv: panes.kill }))
vi.mock('./pump.ts', async (orig) => ({ ...await orig<typeof import('./pump.ts')>(), pumpCall: pump.call, pumpAlive: () => pump.alive }))
vi.mock('./setup.ts', async (orig) => ({ ...await orig<typeof import('./setup.ts')>(), claudeLogged: () => true }))
vi.mock('./provider.ts', async (orig) => ({ ...await orig<typeof import('./provider.ts')>(), preferredTool: () => 'claude' }))
vi.mock('./voicepipe.ts', () => ({ keepWarm() {}, warmCues() {} }))
process.env.WEEVILS_ORCHESTRATOR = '1'
process.env.WEEVILS_BOSS_PROACTIVE = '0'
const { Weevils } = await import('./core.ts')
const { BOSS_DIR } = await import('./boss-turns.ts')
const { PUMP_DIR } = await import('./pump.ts')
const { ORCH_DIR, DATA_DIR } = await import('./config.ts')

let w: any, launch: ReturnType<typeof vi.fn>
const waiting = (id: string) => {
  fs.mkdirSync(PUMP_DIR, { recursive: true })
  fs.writeFileSync(path.join(PUMP_DIR, `${id}.json`), JSON.stringify({ pid: 1, sessionId: id, ready: true, working: false, queued: 0, question: null, exited: null, at: Date.now() }))
}
/** pumpTurns starts the turn ahead without waiting for it. */
const pumpTurns = async () => {
  await w.pumpTurns()
  await vi.waitFor(() => expect(w.spareStarting).toBe(false), { timeout: 2000, interval: 10 })
}
const metrics = () => fs.readFileSync(path.join(BOSS_DIR, 'metrics.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))

beforeEach(() => {
  fs.rmSync(BOSS_DIR, { recursive: true, force: true })
  fs.rmSync(path.join(DATA_DIR, 'state.json'), { force: true })
  fs.rmSync(PUMP_DIR, { recursive: true, force: true })
  pump.call.mockReset().mockResolvedValue({}); pump.alive = true
  panes.kill.mockReset().mockResolvedValue(undefined)
  w = new Weevils()
  vi.spyOn(w, 'sessions').mockImplementation(() => [])
  vi.spyOn(w, 'claudeBossPane').mockReturnValue(undefined)
  vi.spyOn(w, 'bossWorking').mockReturnValue(false)
  vi.spyOn(w, 'ledgerTick').mockResolvedValue(undefined)
  vi.spyOn(w.bossTurns, 'prewarm').mockResolvedValue(undefined)
  launch = vi.spyOn(w, 'spawn').mockImplementation(async (...a: unknown[]) => `wv-pane-${String(a[4]).slice(0, 6)}`) as any
})
afterEach(() => vi.restoreAllMocks())

describe("weevboss's turn started ahead, in weevilsd", () => {
  it('starts between messages, and the next message from the user goes into it', async () => {
    await pumpTurns()
    expect(launch).toHaveBeenCalledTimes(1)
    const [, , , command, id] = launch.mock.calls[0]
    expect(command).toContain('WEEVILS_PUMP_ONESHOT=1')
    expect(command).toContain('--input-format')
    waiting(id)
    await pumpTurns()
    expect(launch).toHaveBeenCalledTimes(1) // one is enough

    w.bossTurns.enqueue('yo')
    await pumpTurns()
    expect(launch).toHaveBeenCalledTimes(1) // no fresh process
    // Small talk: the process started at the chosen effort is keeps medium for ordinary conversation.
    expect(pump.call).toHaveBeenCalledWith(id, expect.objectContaining({ op: 'send', text: expect.stringMatching(/^yo ⟦weevils — right now/) }), 5000)
    expect(w.orchestratorId).toBe(id)
    expect(w.bossTurns.isTurn(id)).toBe(true)
    expect(metrics().at(-1)).toMatchObject({ id, start: 'ahead', fast: true, weight: 'chat' })
  })

  it('a real request goes in at the chosen effort; a process started by an older weevils is replaced', async () => {
    await pumpTurns()
    const id = launch.mock.calls[0][4]
    waiting(id)
    w.bossTurns.enqueue('relaunch the landing build on kusaila')
    await pumpTurns()
    expect(pump.call).toHaveBeenCalledWith(id, { op: 'send', effort: 'high', text: expect.stringMatching(/^relaunch the landing build/) }, 5000)
    await pumpTurns()
    const next = launch.mock.calls[1][4]
    waiting(next)
    w.spare.key = w.spare.key.replace(' spare-v2', '') // started before the effort switch existed
    vi.spyOn(w, 'turnOver').mockReturnValue(true)
    w.bossTurns.enqueue('yo')
    await pumpTurns()
    expect(pump.call).toHaveBeenCalledTimes(1)
    expect(metrics().at(-1).start).toMatch(/^fresh: view, model or effort changed/)
  })

  it('the running turn is followed closely: its words while written, gone once its message is read', async () => {
    await pumpTurns()
    const id = launch.mock.calls[0][4]
    waiting(id)
    w.bossTurns.enqueue('yo')
    await pumpTurns()
    const st = (draft: string, working = true) => fs.writeFileSync(path.join(PUMP_DIR, `${id}.json`), JSON.stringify({ pid: 1, sessionId: id, ready: true, working, queued: 0, question: null, exited: null, at: Date.now(), draft }))
    const bump = vi.spyOn(w, 'bump')
    st('Hey! Nothing')
    w.followTurn()
    expect(w.mainDraft?.text).toBe('Hey! Nothing')
    expect(bump).toHaveBeenCalled()
    // The block ended: the pump moved on, the transcript does not have it yet: still shown (no blink).
    st('')
    w.followTurn()
    expect(w.mainDraft?.text).toBe('Hey! Nothing')
    const file = path.join(w.bossTurns.transcripts, `${id}.jsonl`)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, [
      { type: 'user', timestamp: new Date().toISOString(), sessionId: id, cwd: '/x', uuid: 'u1', message: { role: 'user', content: 'yo' } },
      { type: 'assistant', timestamp: new Date().toISOString(), sessionId: id, cwd: '/x', uuid: 'u2', message: { role: 'assistant', id: 'm1', content: [{ type: 'text', text: 'Hey! Nothing is running.' }] } },
    ].map((x) => JSON.stringify(x)).join('\n') + '\n')
    w.store.scan(Date.now())
    w.followTurn()
    expect(w.mainDraft).toBeNull()
  })

  it("its words reach the live stream; their growth alone is a draft's change, its start and end are not", async () => {
    await pumpTurns()
    const id = launch.mock.calls[0][4]
    waiting(id)
    w.bossTurns.enqueue('yo')
    await pumpTurns()
    const st = (draft: string) => fs.writeFileSync(path.join(PUMP_DIR, `${id}.json`), JSON.stringify({ pid: 1, sessionId: id, ready: true, working: true, queued: 0, question: null, exited: null, at: Date.now(), draft }))
    const heard: [string, string | undefined][] = []
    w.onDraft((k: string, text: string | undefined) => heard.push([k, text]))
    const bump = vi.spyOn(w, 'bump')
    st('Hey! Nothing')
    w.followTurn()
    expect(bump).toHaveBeenLastCalledWith()
    st('Hey! Nothing runs')
    w.followTurn()
    expect(bump).toHaveBeenLastCalledWith('draft')
    w.followTurn() // the same words: nothing
    expect(bump).toHaveBeenCalledTimes(2)
    w.mainDraft = { ...w.mainDraft, at: 0 } // ended long ago, never read: gone
    st('')
    w.followTurn()
    expect(bump).toHaveBeenLastCalledWith()
    expect(heard).toEqual([['main', 'Hey! Nothing'], ['main', 'Hey! Nothing runs'], ['main', undefined]])
  })

  it('a model or effort change closes it; the message then starts fresh under the same id', async () => {
    await pumpTurns()
    const id = launch.mock.calls[0][4]
    waiting(id)
    w.bossTurns.choose('opus', 'low')
    w.bossTurns.enqueue('what is running?')
    await pumpTurns()
    expect(pump.call).not.toHaveBeenCalled()
    expect(launch).toHaveBeenCalledTimes(2)
    const [, , , command, again] = launch.mock.calls[1]
    expect(again).toBe(id)
    expect(command).toContain('weevboss-turn') // the ordinary one-shot command
    expect(metrics().at(-1).start).toMatch(/^fresh: view, model or effort changed/)
  })

  it('a process that is gone is replaced, and one that dies young waits before the next', async () => {
    await pumpTurns()
    const id = launch.mock.calls[0][4]
    fs.mkdirSync(PUMP_DIR, { recursive: true })
    fs.writeFileSync(path.join(PUMP_DIR, `${id}.json`), JSON.stringify({ pid: 1, sessionId: id, ready: false, working: false, exited: { code: 1, at: Date.now() }, at: Date.now() }))
    await pumpTurns()
    expect(w.spare).toBeNull()
    await pumpTurns()
    expect(launch).toHaveBeenCalledTimes(1) // backing off
    w.bossTurns.enqueue('yo')
    await pumpTurns()
    expect(launch).toHaveBeenCalledTimes(2)
    expect(launch.mock.calls[1][3]).toContain('weevboss-turn') // the message never waits for one
  })

  it('a view that moved between messages is rebuilt then, and the waiting process replaced before the message comes', async () => {
    await pumpTurns()
    const id = launch.mock.calls[0][4]
    waiting(id)
    w.spareChecked = 0
    await pumpTurns()
    expect(launch).toHaveBeenCalledTimes(1) // the same view: it keeps waiting
    fs.mkdirSync(ORCH_DIR, { recursive: true })
    fs.writeFileSync(path.join(ORCH_DIR, 'CLAUDE.md'), `# weevboss, new instructions ${Date.now()}`)
    w.spareChecked = 0
    await pumpTurns()
    expect(launch).toHaveBeenCalledTimes(2)
    expect(panes.kill).toHaveBeenCalledWith(`wv-pane-${id.slice(0, 6)}`)
    const next = launch.mock.calls[1][4]
    expect(next).not.toBe(id)
    waiting(next)
    w.bossTurns.enqueue('relaunch the landing build on kusaila')
    await pumpTurns()
    expect(metrics().at(-1)).toMatchObject({ id: next, start: 'ahead', rebuilt: false })
  })

  it('a message to weevboss never waits for Claude Code to say again that it is signed in', async () => {
    const { setClaudeStatusCall } = await import('./claude-credentials.ts')
    setClaudeStatusCall(() => new Promise(() => {})) // `claude auth status` hanging (seen in a copy: 15 s, every message)
    try {
      const sent = await Promise.race([w.sendMain('yo').then(() => 'queued'), new Promise((r) => setTimeout(() => r('waited'), 1000))])
      expect(sent).toBe('queued')
      expect(w.bossTurns.queue.at(-1)?.text).toMatch(/^yo/)
    } finally {
      setClaudeStatusCall()
    }
  })
})

it('a lost warm-input acknowledgement retains the exact reserved turn and never launches a duplicate', async () => {
 await pumpTurns()
 const id=launch.mock.calls[0][4];waiting(id)
 pump.call.mockRejectedValueOnce(new Error('reply lost after input was written'))
 w.bossTurns.enqueue('List my projects','c-reserved',undefined,false,'delivery-reserved')
 await pumpTurns()
 expect(launch).toHaveBeenCalledTimes(1)
 expect(w.bossTurns.queue[0].dispatch).toMatchObject({id,engine:'claude',uncertain:true})
 await pumpTurns()
 expect(launch).toHaveBeenCalledTimes(1)
 expect(pump.call).toHaveBeenCalledTimes(1)
})

it('reconciles an uncertain warm turn only after its exact recorded input appears', async () => {
 await pumpTurns()
 const id=launch.mock.calls[0][4];waiting(id)
 pump.call.mockRejectedValueOnce(new Error('acknowledgement lost'))
 const text='List my projects'
 w.bossTurns.enqueue(text,'capture',undefined,false,'delivery-recovery')
 await pumpTurns()
 const { emptyTranscript }=await import('./transcripts.ts')
 const t=emptyTranscript(path.join(w.bossTurns.transcripts,`${id}.jsonl`),'claude')
 Object.assign(t,{id,cwd:'',lastActivityAt:Date.now(),messages:[{id:'recorded-input',role:'user',text,at:Date.now()}]})
 w.store.byFile.set(t.file,t)
 await pumpTurns()
 expect(w.bossTurns.queue).toHaveLength(0)
 expect(w.bossTurns.isTurn(id)).toBe(true)
 expect(launch).toHaveBeenCalledTimes(1)
})

it('uncertain signed coordination requires the recorded author and source, never matching user wording', async () => {
 await pumpTurns();const id=launch.mock.calls[0][4];waiting(id)
 const {signAs}=await import('./authors.ts')
 const text=signAs('codex','A verified worker report','source-worker')
 pump.call.mockRejectedValueOnce(new Error('ack lost'))
 w.bossTurns.enqueue(text,'capture',undefined,false,'signed-delivery')
 await pumpTurns()
 const {emptyTranscript}=await import('./transcripts.ts')
 const t=emptyTranscript(path.join(w.bossTurns.transcripts,`${id}.jsonl`),'claude')
 Object.assign(t,{id,lastActivityAt:Date.now(),messages:[{id:'m',role:'user',text:'A verified worker report',at:Date.now()}]})
 w.store.byFile.set(t.file,t);await pumpTurns();expect(w.bossTurns.queue).toHaveLength(1)
 t.messages[0]={id:'m',role:'orchestrator',author:'codex',sourceThreadId:'source-worker',text:'A verified worker report',at:Date.now()}
 await pumpTurns();expect(w.bossTurns.queue).toHaveLength(0)
 expect(launch).toHaveBeenCalledTimes(1)
})

it('saves and reads inactive Claude settings through main controls without changing the engine or starting work',async()=>{
 w.relay={bossTool:()=> 'codex'}
 expect(w.bossTool()).toBe('codex')
 const saved=await w.modelControls('__main',{engine:'claude',model:'opus',effort:'medium',reasoningMode:'adaptive'})
 expect(saved).toMatchObject({tool:'claude',selected:{model:'opus',effort:'medium'},reasoningMode:'adaptive',appliesTo:'next-turn',active:false})
 expect(await w.modelControls('__main',undefined,'claude')).toMatchObject({reasoningMode:'adaptive',selected:{model:'opus',effort:'medium'}})
 expect(w.bossTool()).toBe('codex')
 expect(launch).not.toHaveBeenCalled();expect(pump.call).not.toHaveBeenCalled()
 await expect(w.modelControls('__main',undefined,'unconnected-provider')).rejects.toThrow()
})
