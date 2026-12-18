// The last thread each conversation showed, kept on this device (thread-load.ts opens a conversation on it at once):
// in memory, and in localStorage across a reload, bounded (the threads opened last, their last messages, a size each).
// Signing out forgets them all (api.ts logout, next's useAuth).
import type { SessionDetail } from '../../shared/api.ts'
import { historyOnly, inputSignature } from '../../shared/session-history.ts'

/** What the device keeps: the threads opened last, their last messages, a bounded size each. */
export const KEEP_THREADS = 8
export const KEEP_MESSAGES = 80
export const KEEP_CHARS = 200_000

const KEY = 'weevils-thread:'
const INDEX = 'weevils-threads'
const memory = new Map<string, SessionDetail>()
const written = new Map<string, string>()

const storage = (): Storage | null => {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}
const readIndex = (ls: Storage): string[] => {
  try {
    const v = JSON.parse(ls.getItem(INDEX) ?? '[]')
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}
/** What changed in a thread since it was last written (its length, its last message, its state). */
const signature = (d: SessionDetail) => {
  const last = d.messages.at(-1)
  return `${d.messages.length}:${last?.id}:${last?.text.length}:${d.session.status}:${d.session.title}:${inputSignature(d.messages.slice(-KEEP_MESSAGES))}`
}

/** In memory too, the threads opened last only: one per conversation ever opened stayed for the whole day. */
function remember(id: string, d: SessionDetail) {
  const history = historyOnly(d)
  memory.delete(id)
  memory.set(id, history)
  for (const old of memory.keys()) {
    if (memory.size <= KEEP_THREADS) break
    memory.delete(old)
    written.delete(old)
  }
  return history
}

/** Keeps a thread that came back from the server; an empty one never replaces one with messages. */
export function keepThread(d: SessionDetail) {
  const id = d?.session?.id
  if (!id || !Array.isArray(d.messages) || !d.messages.length) return
  remember(id, d)
  const sig = signature(d)
  if (written.get(id) === sig) return
  written.set(id, sig)
  const ls = storage()
  if (!ls) return
  let messages = d.messages.slice(-KEEP_MESSAGES)
  let text = JSON.stringify({ session: d.session, messages })
  while (text.length > KEEP_CHARS && messages.length > 1) {
    messages = messages.slice(Math.ceil(messages.length / 4))
    text = JSON.stringify({ session: d.session, messages })
  }
  const order = [id, ...readIndex(ls).filter((x) => x !== id)]
  for (const old of order.splice(KEEP_THREADS)) ls.removeItem(KEY + old)
  try {
    ls.setItem(KEY + id, text)
    ls.setItem(INDEX, JSON.stringify(order))
  } catch {
    // The device's storage is full: this thread alone, else nothing on disk (memory still has it).
    for (const old of order.slice(1)) ls.removeItem(KEY + old)
    try {
      ls.setItem(KEY + id, text)
      ls.setItem(INDEX, JSON.stringify([id]))
    } catch {
      ls.removeItem(KEY + id)
    }
  }
}

/** The last thread this device saw for a conversation, or null. */
export function keptThread(id: string): SessionDetail | null {
  const m = memory.get(id)
  if (m) return m
  const ls = storage()
  if (!ls) return null
  try {
    const d = JSON.parse(ls.getItem(KEY + id) ?? 'null') as SessionDetail | null
    if (d?.session?.id !== id || !Array.isArray(d.messages) || !d.messages.length) return null
    return remember(id, d)
  } catch {
    return null
  }
}

/** Signing out: nothing of the conversations stays on the device. */
export function forgetThreads() {
  memory.clear()
  written.clear()
  const ls = storage()
  if (!ls) return
  for (const id of readIndex(ls)) ls.removeItem(KEY + id)
  ls.removeItem(INDEX)
}

/** A reload: memory starts empty, the device's copy stays (tests). */
export const forgetMemory = () => {
  memory.clear()
  written.clear()
}
