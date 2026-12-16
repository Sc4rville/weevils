// Read-only photo previews for the authenticated thread. Never publish them into « for you ».
import fs from 'node:fs'
import path from 'node:path'
import { Readable } from 'node:stream'
import type { ServerResponse } from 'node:http'

const TYPES: Record<string, string> = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp', '.heic': 'image/heic' }
const IMAGE_TYPES = new Set(Object.values(TYPES))
/** The largest message with files the app may send (photos are made lighter first, ~0.3 MB each): no count of photos,
 *  only this ceiling, high enough for hundreds of them in one message. */
export const ATTACH_BODY = 256 << 20
const HEADERS = { 'x-content-type-options': 'nosniff', 'cache-control': 'private, no-cache' }

export function attachmentFile(raw: string, roots: string[]): { file: string; type: string } | null {
  try {
    const file = fs.realpathSync(raw)
    const type = TYPES[path.extname(file).toLowerCase()]
    if (!type || !fs.statSync(file).isFile()) return null
    const inside = roots.some((root) => {
      try { return file.startsWith(fs.realpathSync(root) + path.sep) } catch { return false }
    })
    return inside ? { file, type } : null
  } catch { return null }
}

export function serveAttachment(res: ServerResponse, raw: string, roots: string[]) {
  const found = attachmentFile(raw, roots)
  if (!found) { res.writeHead(404); res.end(); return }
  res.writeHead(200, { 'content-type': found.type, ...HEADERS })
  const stream = fs.createReadStream(found.file)
  stream.on('error', () => res.destroy())
  stream.pipe(res)
}

/** The machine a conversation runs on, as this server reaches it (server/remotes.ts Remote). */
export interface AttachmentMachine { url: string; headers(): Record<string, string> }

/** Where the photos of a conversation are read: here (no conversation named, one of this machine's, or one this server
 *  does not list: weevboss's thread, a capture), its machine when that machine answers, else nowhere (null: a 404,
 *  never this machine's file at the same path). */
export function photoSource<R extends AttachmentMachine>(session: string | null, row: (id: string) => { machineId: string } | undefined, here: string, machine: (id: string, machineId: string) => R | undefined): 'here' | R | null {
  if (!session) return 'here'
  const s = row(session)
  if (!s || s.machineId === here) return 'here'
  return machine(session, s.machineId) ?? null
}

/** A photo sent to a conversation on another machine was saved there, and its message names a path on that machine.
 *  It is asked of that machine (its own /api/attachments, its own inbox folders and checks), never read here: the same
 *  path here can be another file (two machines, one user name, a phone that names every photo « image.jpg »). Only an
 *  image comes back; anything else, or a machine that does not answer, is a 404. */
export async function relayAttachment(res: ServerResponse, raw: string, machine: AttachmentMachine, timeout = 30_000) {
  const missing = () => {
    if (res.headersSent) res.destroy()
    else { res.writeHead(404); res.end() }
  }
  try {
    const r = await fetch(`${machine.url}/api/attachments?path=${encodeURIComponent(raw)}`, { headers: machine.headers(), signal: AbortSignal.timeout(timeout) })
    const type = (r.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
    if (!r.ok || !r.body || !IMAGE_TYPES.has(type)) { await r.body?.cancel().catch(() => undefined); return missing() }
    res.writeHead(200, { 'content-type': type, ...HEADERS })
    const body = Readable.fromWeb(r.body as import('node:stream/web').ReadableStream<Uint8Array>)
    body.on('error', () => res.destroy())
    body.pipe(res)
  } catch {
    missing()
  }
}
