import { connectionKeys, type Account, type Member, type Connection, type ConnectionIssue, type ConnectionRequest, type ConnectionState, type ConnectionStep } from '../shared/connections.ts'
import { JOIN_TTL } from './join.ts'
import { LOGIN_TTL } from './claude-login.ts'

type Pair = { line: string; open(): boolean; revoke(): void }
type Show = (step: ConnectionStep) => void
export interface ConnectionDrivers {
  members?(): Member[]
  pair(): Promise<Pair | 'address' | 'vault' | 'ssh'>
  allowed(tool: Account): boolean
  installed(tool: Account): boolean
  install(tool: Account): Promise<boolean>
  check(tool: Account): Promise<boolean>
  accept(tool: Account): void
  device(tool: 'codex' | 'github', signal: AbortSignal, show: Show): Promise<boolean>
  claude: { start(): Promise<string>; submit(code: string): Promise<boolean>; cancel(): void }
  key(name: string): string
  find(name: string): string
  probe(name: string, value: string): Promise<'ok' | 'refused' | 'unknown'>
  save(name: string, value: string): void
}

const idle = { status: 'disconnected' } as const
const connected = { status: 'connected' } as const
const broken = (reason: ConnectionIssue): ConnectionState => ({ status: 'broken', reason })
const waiting = (step: ConnectionStep): ConnectionState => ({ status: 'connecting', step })
type Attempt = { signal: AbortSignal; show: Show; stop?: () => void }
interface Connector {
  check(): Promise<ConnectionState>
  start(job: Attempt): Promise<ConnectionState>
  submit?(job: Attempt, value: string): Promise<ConnectionState>
  current?(): boolean
}

function account(d: ConnectionDrivers, tool: Account): Connector {
  const verify = async (job: Attempt) => {
    job.show({ kind: 'checking' })
    if (!await d.check(tool) || job.signal.aborted) return broken('signIn')
    d.accept(tool)
    return connected
  }
  return {
    async check() {
      if (tool !== 'github' && !d.allowed(tool)) return idle
      if (d.installed(tool) && await d.check(tool)) return connected
      return d.allowed(tool) ? broken('lost') : idle
    },
    async start(job) {
      if (!d.installed(tool)) {
        job.show({ kind: 'installing' })
        if (!await d.install(tool)) return broken('install')
      }
      if (job.signal.aborted) return idle
      job.show({ kind: 'checking' })
      if (await d.check(tool)) {
        if (!job.signal.aborted) d.accept(tool)
        return connected
      }
      if (job.signal.aborted) return idle
      if (tool === 'claude') {
        job.stop = d.claude.cancel
        const url = await d.claude.start()
        if (!/^https:\/\/(?:claude\.ai|claude\.com\/cai|console\.anthropic\.com|platform\.claude\.com)\/oauth\/authorize\?/.test(url)) return broken('signIn')
        return waiting({ kind: 'oauth', url })
      }
      if (!await d.device(tool, job.signal, job.show)) return broken('signIn')
      return verify(job)
    },
    async submit(job, code) {
      if (tool !== 'claude' || !await d.claude.submit(code)) return broken('signIn')
      return verify(job)
    },
  }
}

function key(d: ConnectionDrivers, name: string): Connector {
  const verify = async (job: Attempt | null, value: string) => {
    const result = await d.probe(name, value)
    if (result !== 'ok') return broken(result)
    if (job && !job.signal.aborted) d.save(name, value)
    return connected
  }
  return {
    async check() {
      const value = d.key(name)
      return value ? verify(null, value) : idle
    },
    async start(job) {
      const found = d.find(name)
      if (found && found !== d.key(name) && (await verify(job, found)).status === 'connected') return connected
      return waiting({ kind: 'key' })
    },
    submit: verify,
  }
}

function machine(d: ConnectionDrivers): Connector {
  let invite: Pair | undefined
  return {
    check: async () => idle,
    current: () => !!invite?.open(),
    async start(job) {
      const pair = await d.pair()
      if (typeof pair === 'string') return broken(pair)
      if (job.signal.aborted) { pair.revoke(); return idle }
      invite = pair
      job.stop = () => { invite = undefined; pair.revoke() }
      return waiting({ kind: 'pair', line: pair.line })
    },
  }
}

interface Entry {
  connector: Connector
  state: ConnectionState
  checked?: number
  checking?: Promise<void>
  run?: { owner: string; job: Attempt; abort: AbortController; timer: NodeJS.Timeout }
}

// The registry is per install. Only the initiating device can see an outstanding challenge.
// No submitted value goes in a snapshot, receipt, chat, or persisted job.
export class Connections {
  private entries = new Map<string, Entry>()
  private members?: () => Member[]
  constructor(d: ConnectionDrivers) {
    this.members = d.members
    const register = (id: string, connector: Connector) => this.entries.set(id, { connector, state: idle })
    for (const id of ['claude', 'codex', 'github'] as const) register(id, account(d, id))
    register('machine', machine(d))
    for (const k of connectionKeys) register(k.name, key(d, k.name))
  }

  private finish(e: Entry, state: ConnectionState) {
    if (e.run) {
      clearTimeout(e.run.timer)
      e.run.abort.abort()
      e.run.job.stop?.()
      delete e.run
    }
    e.checked = Date.now()
    e.state = state
  }

  private view(id: string, e: Entry, owner: string): Connection {
    if (e.state.status === 'connecting' && e.state.step.kind === 'pair' && !e.connector.current?.()) this.finish(e, idle)
    if (e.run && e.run.owner !== owner) return { id, ...broken('busy'), action: 'check' }
    if (e.checking) return { id, status: 'connecting', step: { kind: 'checking' }, action: 'check' }
    const action = { disconnected: 'connect', broken: 'retry', connected: 'check', connecting: 'cancel' } as const
    return { id, ...(id === 'machine' && this.members ? { members: this.members() } : {}), ...e.state, action: action[e.state.status] }
  }

  async list(owner: string, includeKeys = false): Promise<Connection[]> {
    // A provider can take seconds to answer. Keep pairing and unrelated rows usable meanwhile.
    // Opening the main screen alone should never send a stored API key to a provider.
    const visible = [...this.entries].filter(([id, e]) => includeKeys || e.run || !connectionKeys.some(k => k.name === id))
    const checks = visible.map(([, e]) => e).filter(e => !e.run && (!e.checked || Date.now() - e.checked > 60_000))
    if (checks.length) {
      let timer: NodeJS.Timeout | undefined
      await Promise.race([
        Promise.all(checks.map(e => this.check(e))),
        new Promise<void>(resolve => { timer = setTimeout(resolve, 200) }),
      ])
      clearTimeout(timer)
    }
    return visible.map(([id, e]) => this.view(id, e, owner))
  }

  private check(e: Entry) {
    if (e.checking) return e.checking
    const pending = e.connector.check().catch(() => broken('unknown')).then(state => {
      if (e.checking === pending) {
        delete e.checking
        this.finish(e, state)
      }
    })
    return e.checking = pending
  }

  async act(owner: string, req: ConnectionRequest): Promise<Connection | null> {
    const e = this.entries.get(req?.id)
    if (!e) return null
    const { id, action } = req
    const view = () => this.view(id, e, owner)
    if (e.run && e.run.owner !== owner) return view()
    if (action === 'cancel') {
      if (e.run) { this.finish(e, idle); delete e.checked }
      return view()
    }
    if (action === 'check') {
      if (!e.run) await this.check(e)
      return view()
    }
    let task: Promise<ConnectionState>
    if (action === 'submit') {
      if (!e.run || !e.connector.submit || e.state.status !== 'connecting' || !['oauth', 'key'].includes(e.state.step.kind)) return null
      const value = typeof req.value === 'string' ? req.value.trim() : ''
      if (!value || value.length > 4096 || /[\s\x00-\x1f]/.test(value)) return null
      e.run.job.show({ kind: 'checking' })
      task = e.connector.submit(e.run.job, value)
    } else {
      if (action !== 'connect' && action !== 'retry') return null
      if (e.run) return view()
      delete e.checking
      const abort = new AbortController()
      const job: Attempt = { signal: abort.signal, show: step => { if (!abort.signal.aborted) e.state = waiting(step) } }
      const timer = setTimeout(() => this.finish(e, broken('expired')), id === 'machine' ? JOIN_TTL : LOGIN_TTL)
      timer.unref()
      e.run = { owner, job, abort, timer }
      job.show({ kind: 'checking' })
      task = e.connector.start(job)
    }
    const run = e.run
    void task.catch(() => broken('unknown')).then(state => {
      if (e.run !== run) return
      if (state.status === 'connecting') e.state = state
      else this.finish(e, state)
    })
    return view()
  }
}
