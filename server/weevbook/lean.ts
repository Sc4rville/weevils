// Lean raw (2026-11-30): the provider's lines as the weevbook itself keeps them, no longer a full copy of each
// conversation. The full lines stay where they always were, in Claude Code's and Codex's own files on this machine;
// the weevbook keeps what resuming the thread elsewhere needs:
//
//   1. the slim cuts the vault already makes (slim.ts): a tool result over 20 KB keeps its first and last 8 KB and a
//      marker naming this machine, Claude Code's own copy of a result (`toolUseResult`) goes over 2 KB;
//   2. an image the person sent is stored once: its bytes are already the thread's attachment
//      (attachments/<sha256>.<ext>), so the raw line keeps `weevbook:sha256:<hex>` in place of the base64. A thread
//      rebuilt for its provider (resume.ts rebuild) gets the bytes back from the attachment.
//
// A line with nothing to cut is the same bytes. A signed block (`thinking`, Codex's `encrypted_content`) is never
// touched: images live in the person's own messages, and the slim cuts splice only the cut value.

import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { Provider } from './journal.ts'
import { slimLine } from './slim.ts'

/** What stands in a raw line for an image kept as an attachment. */
export const IMAGE_REF = 'weevbook:sha256:'
const REF = /weevbook:sha256:([0-9a-f]{64})/g

/** Base64 runs long enough to be an image (a few hundred bytes of picture at least). */
const B64 = /"(data|image_url)":"(data:([\w/+.-]+);base64,)?([A-Za-z0-9+/]{256,}={0,2})"/g

/**
 * One raw line, lean. `images`: the SHA-256 of the images this very line brought as attachments (the adapter's
 * `attachment` events for it); only those are replaced, so a reference always has its file in the same write.
 */
export function leanLine(line: string, provider: Provider, machine: string, images: ReadonlySet<string> = new Set()): string {
  let out = slimLine(line, provider, machine)
  if (!images.size) return out
  const want = provider === 'claude' ? '"data"' : '"image_url"'
  if (!out.includes(want)) return out
  out = out.replace(B64, (m, key: string, prefix: string | undefined, _mime: string | undefined, b64: string) => {
    if ((provider === 'claude') !== (key === 'data') || (provider === 'codex') !== !!prefix) return m
    const sha = crypto.createHash('sha256').update(Buffer.from(b64, 'base64')).digest('hex')
    return images.has(sha) ? `"${key}":"${prefix ?? ''}${IMAGE_REF}${sha}"` : m
  })
  return out
}

/** The thread's attachment files, by SHA-256. */
function attachmentsOf(dir: string): Map<string, string> {
  const out = new Map<string, string>()
  for (const n of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
    const m = /^([0-9a-f]{64})(\.[\w]+)?$/.exec(n)
    if (m) out.set(m[1], path.join(dir, n))
  }
  return out
}

/** An image block whose bytes are gone: a few words in its place (the provider refuses an image it can't read). */
function dropImages(v: unknown): unknown {
  if (Array.isArray(v)) {
    return v.map((x) => {
      if (x && typeof x === 'object') {
        const o = x as Record<string, any>
        if (o.type === 'image' && typeof o.source?.data === 'string' && o.source.data.startsWith(IMAGE_REF)) return { type: 'text', text: '[image not kept]' } // i18n-ignore: a provider line, read by the model
        if (o.type === 'input_image' && typeof o.image_url === 'string' && o.image_url.includes(IMAGE_REF)) return { type: 'input_text', text: '[image not kept]' } // i18n-ignore: a provider line, read by the model
      }
      return dropImages(x)
    })
  }
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, dropImages(x)]))
  return v
}

/**
 * Raw lines rebuilt for the provider: each image reference gets its base64 back from `attachmentsDir`. A reference
 * whose file is missing becomes a short text block, never a broken image.
 */
export function inflateImages(text: string, attachmentsDir: string): string {
  if (!text.includes(IMAGE_REF)) return text
  const files = attachmentsOf(attachmentsDir)
  const cache = new Map<string, string | null>()
  const b64 = (sha: string) => {
    if (!cache.has(sha)) {
      const f = files.get(sha)
      cache.set(sha, f ? fs.readFileSync(f).toString('base64') : null)
    }
    return cache.get(sha)!
  }
  return text
    .split('\n')
    .map((line) => {
      if (!line.includes(IMAGE_REF)) return line
      let missing = false
      const filled = line.replace(REF, (m, sha: string) => b64(sha) ?? ((missing = true), m))
      if (!missing) return filled
      try {
        return JSON.stringify(dropImages(JSON.parse(filled)))
      } catch {
        return filled
      }
    })
    .join('\n')
}
