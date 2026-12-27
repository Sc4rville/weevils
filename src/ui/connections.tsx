import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import { connectionKeys, type Connection, type ConnectionRequest, type ConnectionStep } from '../../shared/connections.ts'
import { keySource } from '../../shared/key-sources.ts'
import { api } from '../api'
import { useT } from '../i18n'
import M from '../i18n/connections'
import { useApp } from './app-context'
import { Line, ToolIcon } from './bits'
import { copyText } from './copy'
import { Icon, Mark } from './icons'
import { WeevilLoading } from './loading'
import { Shell } from './shell'
import './away.css'
import './connections.css'

function Step({ id, name, step, submit }: { id: string; name: string; step: ConnectionStep; submit(value: string): void }) {
  const t = useT(M)
  const [copied, setCopied] = useState<boolean>()
  const field = useRef<HTMLInputElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => { panel.current?.scrollIntoView?.({ block: 'nearest' }) }, [step.kind])
  if (step.kind === 'installing' || step.kind === 'checking') return null
  const paste = async () => {
    try {
      const value = await navigator.clipboard.readText()
      if (field.current) field.current.value = value.trim()
    } catch { field.current?.focus() }
  }
  return <div ref={panel} className="in away connection-step">
    {step.kind === 'pair' && <>
      <p>{t.pair}</p>
      <button className="away-copy living lk-do" onClick={async () => setCopied(await copyText(step.line))}>{copied ? t.copied : t.copy}</button>
      {copied === false && <><p>{t.manual}</p><code className="away-line">{step.line}</code></>}
    </>}
    {step.kind === 'device' && <>
      <a className="living lk-do" href={step.url} target="_blank" rel="noopener noreferrer" onClick={() => void copyText(step.code)}>{t.copyOpen(name)}</a>
      <span className="meta">{step.code} · {t.waiting}</span>
    </>}
    {(step.kind === 'oauth' || step.kind === 'key') && <>
      <a className="living lk-do" href={step.kind === 'oauth' ? step.url : keySource(id).create} target="_blank" rel="noopener noreferrer">{step.kind === 'oauth' ? t.open(name) : t.create}</a>
      <form className="connection-field" onSubmit={ev => {
        ev.preventDefault()
        if (!field.current?.value.trim()) return
        submit(field.current.value.trim())
        field.current.value = ''
      }}>
        <input ref={field} type="password" autoComplete="off" autoCapitalize="off" spellCheck={false} required maxLength={4096}
          aria-label={step.kind === 'key' ? t.key : t.code} placeholder={step.kind === 'key' ? t.key : t.code} />
        <button type="button" className="link" onClick={paste}>{t.paste}</button>
        <button className="link strong" type="submit">{t.submit}</button>
      </form>
    </>}
  </div>
}

export function ConnectionsPage({ finish, initial }: { finish?: () => void; initial?: string }) {
  const t = useT(M)
  const { snap, push } = useApp()
  const [items, setItems] = useState<Connection[]>()
  const [error, setError] = useState(false)
  const [keys, setKeys] = useState<boolean | undefined>(initial && connectionKeys.some(k => k.name === initial) ? true : undefined)
  const showKeys = keys ?? items?.some(x => connectionKeys.some(k => k.name === x.id) && ((x.status === 'connecting' && x.action !== 'check') || x.status === 'broken'))
  const [busy, setBusy] = useState('')
  const revision = useRef(0)
  const load = useCallback(async () => {
    const n = ++revision.current
    try {
      const rows = await api.connections(!!showKeys)
      if (n === revision.current) { setItems(rows); setError(false) }
    } catch { if (n === revision.current) setError(true) }
  }, [showKeys])
  const members = items?.find(x => x.id === 'machine')?.members?.filter(m => !snap.machines.some(live => live.id === m.id))
  const pending = members?.some(m => m.status === 'installing') || items?.some(x => x.status === 'connecting' || (x.status === 'broken' && x.reason === 'busy'))
  useEffect(() => {
    if (busy) return
    let gone = false, timer: ReturnType<typeof setTimeout>
    const poll = async () => {
      await load()
      if (!gone) timer = setTimeout(poll, pending ? 1200 : 60_000)
    }
    void poll()
    window.addEventListener('focus', load)
    return () => { gone = true; clearTimeout(timer); window.removeEventListener('focus', load) }
  }, [load, pending, busy])

  const act = async (req: ConnectionRequest) => {
    ++revision.current
    setBusy(req.id)
    try {
      const updated = await api.connect(req)
      setItems(xs => xs?.map(x => x.id === updated.id ? updated : x))
      setError(false)
    } catch { setError(true) }
    finally { setBusy('') }
  }
  const started = useRef(false)
  useEffect(() => {
    if (!initial || initial === 'claude' || initial === 'codex' || !items || started.current) return
    const row = items.find(x => x.id === initial)
    if (row?.status === 'connecting' && row.action === 'check') return
    started.current = true
    if (row?.action === 'connect') void act({ id: initial, action: 'connect' })
  }, [initial, items])

  const row = (id: string) => {
    const item = items?.find(x => x.id === id)
    if (!item) return null
    const key = connectionKeys.find(k => k.name === id)
    const name = key?.label ?? t[id as 'claude' | 'codex' | 'github' | 'machine']
    const step = item.status === 'connecting' ? item.step : null
    const reason = item.status === 'broken' ? t[item.reason] : undefined
    const checking = !!step && item.action === 'check'
    const canCancel = !checking && (step?.kind === 'checking' || step?.kind === 'installing')
    const value = busy === id || checking ? t.checking : step?.kind === 'checking' ? t.connecting :
      step?.kind === 'installing' ? t.installing : item.status === 'connected' ? t.connected :
      id === 'machine' && item.status === 'disconnected' ? undefined : t[item.action]
    const offer = finish && item.status === 'disconnected' && !key && id !== 'machine'
    const mark = id === 'machine' ? '+' : id === 'github' ? <Mark name="github" /> : key ? '#' : <ToolIcon tool={id} size={18} />
    return <Fragment key={id}>
      <Line ch={mark} value={offer ? undefined : value} meta={canCancel ? t.cancel : undefined} disabled={!!busy || checking} go={step || item.status === 'connected' ? null : '→'}
        label={item.status === 'connected' ? [name, t.connected, t.check].join(', ') : undefined}
        onClick={() => void act({ id, action: item.action })}>{offer ? t.connectTo(name) : name}</Line>
      {reason && <div className="in connection-step meta" role="status">{reason}</div>}
      {step && <Step key={step.kind} id={id} name={name} step={step} submit={value => void act({ id, action: 'submit', value })} />}
    </Fragment>
  }
  const ready = items?.some(x => (x.id === 'claude' || x.id === 'codex') && x.status === 'connected')
  return <Shell slot={finish ? 'agent' : 'calm'} kicker={finish ? '' : t.settings} title={finish ? t.welcome : t.title}
    foot={finish && <Line ch={ready ? '✓' : '→'} go={null} onClick={finish}>{ready ? t.next : t.skip}</Line>}>
    {error && <Line ch="!" value={t.retry} onClick={load}>{t.issue}</Line>}
    {!items && !error && <WeevilLoading />}
    {items && <div className="connections">
      <div className="in label">{finish && !ready ? t.choose : t.ai}</div>
      {items.some(x => (x.id === 'claude' || x.id === 'codex') && x.action === 'connect') &&
        <div className="in meta">{t.consent}</div>}
      {row('claude')}{row('codex')}
      <div className="in label">{t.machines}</div>
      {snap.machines.map(m => {
        const installing = m.away?.why === 'joining'
        const status = m.off ? t.off : m.online ? t.connected : installing ? t.installing : m.away?.why === 'failed' ? t.failed : t.offline
        const repair = !m.online && !installing && !m.off
        const open = finish ? repair ? () => void act({ id: 'machine', action: 'connect' }) : undefined
          : () => push({ kind: 'machine', projectId: '', machine: m.id })
        return <Line key={m.id} ch="@" value={status} go={open && repair ? '→' : null} disabled={!open}
          meta={repair ? m.away?.detail || t.reconnect : undefined} onClick={open}>{m.name}</Line>
      })}
      {members?.map(m => <Line key={m.id} ch="@" value={t[m.status]} disabled={m.status !== 'failed'}
        go={m.status === 'failed' ? '→' : null} meta={m.status === 'failed' ? t.retry : undefined}
        onClick={() => void act({ id: 'machine', action: 'connect' })}>{m.id.replace(/-[a-f0-9]{9}$/, '')}</Line>)}
      {row('machine')}
      <div className="in label">{t.other}</div>
      {row('github')}
      <Line ch="#" go={null} value={<Icon name="chevron" dir={showKeys ? 'up' : 'down'} />} onClick={() => setKeys(!showKeys)}>{t.keys}</Line>
      {showKeys && (items.some(x => connectionKeys.some(k => k.name === x.id))
        ? connectionKeys.map(k => row(k.name)) : <WeevilLoading />)}
    </div>}
  </Shell>
}
