import fs from 'node:fs'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { PassThrough } from 'node:stream'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { attachmentFile, photoSource, relayAttachment, type AttachmentMachine } from './attachments.ts'
it('allows inbox photos while refusing missing files, non-images and symlink escapes', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'thread-photos-'))
  try {
    const inbox = path.join(dir, 'inbox'); fs.mkdirSync(inbox)
    const photo = path.join(inbox, 'photo.jpg'); fs.writeFileSync(photo, 'photo')
    const outside = path.join(dir, 'outside.jpg'); fs.writeFileSync(outside, 'private')
    fs.symlinkSync(outside, path.join(inbox, 'escape.jpg'))
    fs.writeFileSync(path.join(inbox, 'private.txt'), 'private')
    expect(attachmentFile(photo, [inbox])).toEqual({ file: photo, type: 'image/jpeg' })
    for (const file of [outside, path.join(inbox, '../outside.jpg'), path.join(inbox, 'escape.jpg'), path.join(inbox, 'private.txt'), path.join(inbox, 'missing.jpg')]) {
      expect(attachmentFile(file, [inbox])).toBeNull()
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

it('reads the photos of a conversation on another machine from that machine, never a file of the same path here', () => {
  const far = { url: 'http://127.0.0.1:1', headers: () => ({}) }
  const rows: Record<string, { machineId: string }> = { mine: { machineId: 'vps' }, theirs: { machineId: 'laptop' }, gone: { machineId: 'old-pc' } }
  const at = (session: string | null) => photoSource(session, (id) => rows[id], 'vps', (_id, machine) => (machine === 'laptop' ? far : undefined))
  expect(at(null)).toBe('here') // weevboss's thread, a capture
  expect(at('mine')).toBe('here')
  expect(at('unlisted')).toBe('here')
  expect(at('theirs')).toBe(far)
  expect(at('gone')).toBeNull() // its machine does not answer: a 404, not this machine's file
})

describe('relayAttachment', () => {
  let server: http.Server
  let url = ''
  const asked: { path: string | null; token: string | undefined }[] = []
  beforeAll(async () => {
    server = http.createServer((req, res) => {
      const u = new URL(req.url ?? '/', 'http://x')
      asked.push({ path: u.searchParams.get('path'), token: req.headers['x-weevils-local'] as string | undefined })
      if (u.pathname !== '/api/attachments') { res.writeHead(404); return res.end() }
      const p = u.searchParams.get('path')
      if (p === '/far/inbox/a.jpg') { res.writeHead(200, { 'content-type': 'image/jpeg' }); return res.end('JPEGDATA') }
      if (p === '/far/inbox/page.html') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<script>') }
      res.writeHead(404); res.end()
    })
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })
  afterAll(() => new Promise<void>((r) => server.close(() => r())))

  const relay = async (raw: string, machine: AttachmentMachine = { url, headers: () => ({ 'x-weevils-local': 'tok' }) }) => {
    const out = new PassThrough()
    const chunks: Buffer[] = []
    out.on('data', (c: Buffer) => chunks.push(c))
    const res = Object.assign(out, { headersSent: false, status: 0, type: '' as string | undefined, writeHead(this: any, status: number, headers?: Record<string, string>) { this.status = status; this.type = headers?.['content-type']; this.headersSent = true; return this } })
    await relayAttachment(res as unknown as http.ServerResponse, raw, machine, 2000)
    await new Promise((r) => (out.writableEnded ? r(null) : out.on('finish', r)))
    return { status: res.status, type: res.type, body: Buffer.concat(chunks).toString() }
  }

  it('passes the picture through, asked with the machine token', async () => {
    expect(await relay('/far/inbox/a.jpg')).toEqual({ status: 200, type: 'image/jpeg', body: 'JPEGDATA' })
    expect(asked.at(-1)).toEqual({ path: '/far/inbox/a.jpg', token: 'tok' })
  })
  it('anything but a picture, a missing file or a machine that does not answer: a 404', async () => {
    expect((await relay('/far/inbox/page.html')).status).toBe(404)
    expect((await relay('/far/inbox/gone.jpg')).status).toBe(404)
    expect((await relay('/far/inbox/a.jpg', { url: 'http://127.0.0.1:9', headers: () => ({}) })).status).toBe(404)
  })
})
