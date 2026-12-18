// Passive transcript measurements. Never sends a request or exports text, paths or source identifiers.
import { bossComplexity, type Complexity } from './boss-policy.ts'
export interface ProfileEvent { at: number; kind: 'input' | 'text' | 'final' | 'call' | 'result' | 'end'; text?: string; call?: string }
export interface BossSample { provider: 'claude' | 'codex'; complexity: Complexity; firstRecordedTextMs: number; lastRecordedTextMs: number; completionMs?: number; toolMs: number; calls: number }

export function profileEvents(provider: BossSample['provider'], events: readonly ProfileEvent[]): BossSample[] {
  const out: BossSample[] = []
  let current: { at: number; complexity: Complexity; first?: number; last?: number; end?: number; tools: Map<string, number>; toolMs: number; calls: number } | undefined
  const finish = () => {
    if (!current || current.first === undefined || current.last === undefined) return
    out.push({ provider, complexity: current.complexity, firstRecordedTextMs: current.first - current.at, lastRecordedTextMs: current.last - current.at, ...(current.end !== undefined ? { completionMs: current.end - current.at } : {}), toolMs: current.toolMs, calls: current.calls })
  }
  for (const e of events) {
    if (!Number.isFinite(e.at)) continue
    if (e.kind === 'input') {
      finish()
      current = { at: e.at, complexity: bossComplexity(e.text ?? ''), tools: new Map(), toolMs: 0, calls: 0 }
    } else if (current && e.at >= current.at) {
      if (e.kind === 'text' || e.kind === 'final') { current.first ??= e.at; current.last = e.at; if (e.kind === 'final') current.end = e.at }
      if (e.kind === 'call' && e.call) { current.tools.set(e.call, e.at); current.calls++ }
      if (e.kind === 'result' && e.call && current.tools.has(e.call)) { current.toolMs += e.at - current.tools.get(e.call)!; current.tools.delete(e.call) }
      if (e.kind === 'end') current.end = e.at
    }
  }
  finish()
  return out
}

export function recordedEvents(provider: BossSample['provider'], raw: string): ProfileEvent[] {
  const events: ProfileEvent[] = []
  const userItems = provider === 'codex' && raw.split('\n').some(line => {
    if (!line.includes('response_item')) return false
    try { const r = JSON.parse(line); return r.type === 'response_item' && r.payload?.type === 'message' && r.payload.role === 'user' } catch { return false }
  })
  for (const line of raw.split('\n')) {
    let o: any
    try { o = JSON.parse(line) } catch { continue }
    const at = Date.parse(o.timestamp)
    if (!Number.isFinite(at) || o.isSidechain || o.isMeta || o.isCompactSummary || o.isApiErrorMessage) continue
    if (provider === 'claude') {
      const content = o.message?.content
      if (o.type === 'user') {
        const text = typeof content === 'string' ? content : Array.isArray(content) ? content.filter((c: any) => c.type === 'text').map((c: any) => c.text).join('\n') : ''
        if (text.trim() && !text.startsWith('<') && !text.startsWith('[Request interrupted')) events.push({ at, kind: 'input', text: text.replace(/\s*⟦weevils[\s\S]*$/, '') })
        if (Array.isArray(content)) for (const c of content) if (c.type === 'tool_result') events.push({ at, kind: 'result', call: c.tool_use_id })
      }
      if (o.type === 'assistant' && Array.isArray(content)) for (const c of content) {
        if (c.type === 'text' && c.text?.trim()) events.push({ at, kind: 'text' })
        if (c.type === 'tool_use') events.push({ at, kind: 'call', call: c.id })
      }
      if (o.type === 'system' && o.subtype === 'turn_duration') events.push({ at, kind: 'end' })
    } else {
      const p = o.payload
      if (!userItems && o.type === 'event_msg' && p?.type === 'user_message' && p.message?.trim()) events.push({ at, kind: 'input', text: p.message.replace(/\s*⟦weevils[\s\S]*$/, '') })
      if (userItems && o.type === 'response_item' && p?.type === 'message' && p.role === 'user') {
        const text = (p.content ?? []).filter((c: any) => typeof c.text === 'string').map((c: any) => c.text).join('\n').trim()
        if (text) events.push({ at, kind: 'input', text: text.replace(/\s*⟦weevils[\s\S]*$/, '') })
      }
      if (o.type === 'response_item' && p?.type === 'message' && p.role === 'assistant' && p.content?.some((c: any) => c.text?.trim())) events.push({ at, kind: p.phase === 'final_answer' ? 'final' : 'text' })
      if (o.type === 'response_item' && ['function_call', 'custom_tool_call'].includes(p?.type)) events.push({ at, kind: 'call', call: p.call_id })
      if (o.type === 'response_item' && ['function_call_output', 'custom_tool_call_output'].includes(p?.type)) events.push({ at, kind: 'result', call: p.call_id })
      if (o.type === 'event_msg' && p?.type === 'task_complete') events.push({ at, kind: 'end' })
    }
  }
  return events
}

export function profileSummary(samples: readonly BossSample[]) {
  const quantile = (xs: number[], q: number) => { xs.sort((a, b) => a - b); return xs.length ? Math.round(xs[Math.ceil(xs.length * q) - 1]) : null }
  return (['claude', 'codex'] as const).flatMap(provider => (['ordinary', 'complex', 'deep'] as const).map(complexity => {
    const rows = samples.filter(s => s.provider === provider && s.complexity === complexity)
    const metric = (key: 'firstRecordedTextMs' | 'lastRecordedTextMs' | 'completionMs' | 'toolMs' | 'calls') => {
      const xs = rows.map(r => r[key]).filter((n): n is number => n !== undefined)
      return { n: xs.length, p50: quantile([...xs], .5), p95: quantile([...xs], .95) }
    }
    return { provider, complexity, n: rows.length, firstRecordedTextMs: metric('firstRecordedTextMs'), lastRecordedTextMs: metric('lastRecordedTextMs'), completionMs: metric('completionMs'), toolMs: metric('toolMs'), calls: metric('calls') }
  }))
}
