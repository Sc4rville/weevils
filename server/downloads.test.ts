import fs from 'node:fs'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { DownloadMirror, MIRROR_MAX_BYTES, downloadDirs, downloadsText, fetchText, listDownloads, localList, safeName, sendLocal, sharingOn, type RemoteLike } from './downloads.ts'
import { Remote, remoteTokenFile } from './remotes.ts'
import { chooseTz } from './user-time.ts'

const tmps: string[] = []
const servers: http.Server[] = []
const tmp = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-dl-'))
  tmps.push(d)
  return d
}
afterEach(() => {
  for (const s of servers.splice(0)) s.close()
  for (const d of tmps.splice(0)) fs.rmSync(d, { recursive: true, force: true })
  delete process.env.WEEVILS_SHARE_DOWNLOADS
})

const HOUR = 3600_000
/** A file in dir, last written `ago` ms before now. */
function put(dir: string, name: string, data: string | Buffer, ago = 60_000) {
  const f = path.join(dir, name)
  fs.writeFileSync(f, data)
  const t = new Date(Date.now() - ago)
  fs.utimesSync(f, t, t)
  return f
}

it('lists only finished plain files of the downloads folder, newest first', () => {
  const home = tmp()
  const dl = path.join(home, 'Downloads')
  fs.mkdirSync(dl)
  put(dl, 'old.pdf', 'pdf', 3 * HOUR)
  put(dl, 'Weevils.wav', Buffer.from([0x52, 0x49, 0x46, 0x46, 0, 0, 1, 2]))
  put(dl, '.hidden', 'x')
  put(dl, 'movie.mp4.crdownload', 'x')
  put(dl, 'song.ogg', '') // Firefox's empty placeholder…
  put(dl, 'song.ogg.part', 'x') // …next to the download in progress
  put(dl, 'empty.txt', '')
  put(dl, 'fresh.zip', 'still growing', 1000)
  fs.mkdirSync(path.join(dl, 'folder'))
  fs.symlinkSync(path.join(home, 'secret'), path.join(dl, 'link.txt'))
  fs.writeFileSync(path.join(home, 'secret'), 'not shared')
  expect(downloadDirs(home, { wslUsers: '' })).toEqual([dl])
  expect(listDownloads([dl]).map((i) => i.name)).toEqual(['Weevils.wav', 'old.pdf'])
})

it('finds the desktop’s localised folder and the Windows side under WSL', () => {
  const home = tmp()
  fs.mkdirSync(path.join(home, '.config'))
  fs.writeFileSync(path.join(home, '.config', 'user-dirs.dirs'), 'XDG_DESKTOP_DIR="$HOME/Bureau"\nXDG_DOWNLOAD_DIR="$HOME/Téléchargements"\n')
  fs.mkdirSync(path.join(home, 'Téléchargements'))
  const users = path.join(home, 'Users')
  fs.mkdirSync(path.join(users, 'alex', 'Downloads'), { recursive: true })
  fs.mkdirSync(path.join(users, 'Public', 'Downloads'), { recursive: true })
  expect(downloadDirs(home, { wslUsers: users })).toEqual([path.join(home, 'Téléchargements'), path.join(users, 'alex', 'Downloads')])
})

it('is on by default except on a Mac, and the setting wins', () => {
  expect(sharingOn({}, 'linux')).toBe(true)
  expect(sharingOn({}, 'darwin')).toBe(false)
  expect(sharingOn({ WEEVILS_SHARE_DOWNLOADS: '0' }, 'linux')).toBe(false)
  expect(sharingOn({ WEEVILS_SHARE_DOWNLOADS: '1' }, 'darwin')).toBe(true)
  expect(localList({ dirs: [], on: false })).toEqual({ on: false, items: [] })
  expect(['a.wav', 'x y (1).mp3'].every(safeName)).toBe(true)
  expect(['', '.', '..', '../x', 'a/b', '.bashrc', 'a\\b'].some(safeName)).toBe(false)
})

/** A connected machine: its own weevilsd's two routes over its downloads folder. */
async function machine(dirs: string[], o: { on?: boolean; old?: boolean } = {}) {
  const s = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://x')
    if (o.old) return void res.writeHead(404).end()
    if (url.pathname === '/api/downloads/local') return void res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(localList({ dirs, on: o.on ?? true })))
    if (url.pathname === '/api/downloads/local/file') return void sendLocal(url.searchParams.get('name') ?? '', res, { dirs, on: o.on ?? true })
    res.writeHead(404).end()
  })
  servers.push(s)
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', r))
  return `http://127.0.0.1:${(s.address() as AddressInfo).port}`
}
const remote = (id: string, url: string, online = true): RemoteLike => ({ id, url, online, headers: () => ({}), machineId: () => id, away: () => ({ since: Date.UTC(2026, 10, 30, 14, 3) }) })

it('copies the last day’s downloads of a connected machine, binary, once; older or bigger ones on demand', async () => {
  const pc = tmp()
  const wav = Buffer.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0xff, 0xfe, 0, 1])
  put(pc, 'Weevils.wav', wav, 5 * 60_000)
  put(pc, 'invoice.pdf', 'old one', 3 * 24 * HOUR)
  const big = path.join(pc, 'film.mkv')
  fs.writeFileSync(big, '')
  fs.truncateSync(big, MIRROR_MAX_BYTES + 1) // sparse: nothing written
  fs.utimesSync(big, new Date(), new Date(Date.now() - HOUR))
  const home = tmp()
  const r = remote('kusaila', await machine([pc]))
  const mirror = new DownloadMirror({ home, dataDir: path.join(home, 'data'), remotes: () => [r], on: () => true })

  const got = await mirror.tick()
  const copy = path.join(home, 'Downloads', 'kusaila', 'Weevils.wav')
  expect(got).toEqual([copy])
  expect(fs.readFileSync(copy).equals(wav)).toBe(true)
  // Its date is the download's, not the copy's.
  expect(Math.abs(fs.statSync(copy).mtimeMs - fs.statSync(path.join(pc, 'Weevils.wav')).mtimeMs)).toBeLessThan(1000)
  expect(fs.readdirSync(path.join(home, 'Downloads', 'kusaila'))).toEqual(['Weevils.wav'])

  // Deleted here: not copied again by itself.
  fs.rmSync(copy)
  expect(await mirror.tick()).toEqual([])

  // What an agent reads, then the old one on demand (with or without « Downloads/ »).
  const text = await downloadsText(mirror, [r])
  expect(text).toMatch(/^kusaila \(online\)/)
  expect(text).toMatch(/invoice\.pdf .*weevils fetch kusaila:invoice\.pdf/)
  const f = await fetchText(mirror, [r], 'kusaila:Downloads/invoice.pdf')
  expect(f).toEqual({ ok: true, text: path.join(home, 'Downloads', 'kusaila', 'invoice.pdf') })
  expect(fs.readFileSync(f.text, 'utf8')).toBe('old one')
  expect(await downloadsText(mirror, [r])).toMatch(/invoice\.pdf .*here: /)
  const dest = tmp()
  expect(await fetchText(mirror, [r], 'kusaila:Weevils.wav', dest)).toEqual({ ok: true, text: path.join(dest, 'Weevils.wav') })
  expect((await fetchText(mirror, [r], 'kusaila:nope.wav')).text).toMatch(/has no "nope\.wav"/)
  // Nothing outside that folder, whatever the name says.
  expect((await fetchText(mirror, [r], 'kusaila:../.ssh/id_ed25519')).ok).toBe(false)
})

it('says plainly when the machine is offline, unknown, too old or has sharing off', async () => {
  chooseTz('Europe/Paris')
  const home = tmp()
  const mirror = new DownloadMirror({ home, dataDir: home, remotes: () => [], on: () => true })
  const off = remote('kusaila', 'http://127.0.0.1:9', false)
  const offline = await fetchText(mirror, [off], 'kusaila:Weevils.wav')
  expect(offline.ok).toBe(false)
  // On the person's clock (server/user-time.ts), the zone named: 14:03 UTC is 15:03 in Paris.
  expect(offline.text).toMatch(/^\S+: offline since 2026-11-30 15:03 \(Paris time\)\. .*never use something else in its place/)
  expect(await downloadsText(mirror, [off])).toMatch(/^kusaila: offline since .*\n\nUse the file itself, never a stand-in/)
  expect((await fetchText(mirror, [off], 'laptop:x.wav')).text).toBe('no machine called "laptop" (weevils downloads lists them)')
  expect(await downloadsText(mirror, [remote('old', await machine([], { old: true }))])).toMatch(/too old to share/)
  const shut = remote('shut', await machine([tmp()], { on: false }))
  expect(await downloadsText(mirror, [shut])).toMatch(/^shut: sharing downloads is off on that machine\n/)
  expect(await mirror.tick()).toEqual([])
  process.env.WEEVILS_SHARE_DOWNLOADS = '0'
  expect(await downloadsText(mirror, [off])).toMatch(/^sharing downloads is off on this machine/)
})

it('a leftover machine entry that never answered and has no token is a ghost: not listed', () => {
  const dataDir = tmp()
  const r = new Remote('leftover-dl-test', 'http://127.0.0.1:9', () => undefined, { dataDir, weevbookDir: dataDir })
  expect(r.ghost()).toBe(true)
  const token = remoteTokenFile('leftover-dl-test')
  fs.mkdirSync(path.dirname(token), { recursive: true })
  fs.writeFileSync(token, 'x')
  try {
    expect(r.ghost()).toBe(false)
  } finally {
    fs.rmSync(token)
  }
  // Seen once: a real machine, offline, still listed.
  fs.mkdirSync(path.join(dataDir, 'remotes'), { recursive: true })
  fs.writeFileSync(path.join(dataDir, 'remotes', 'seen-dl-test.seen'), String(Date.now() - HOUR))
  expect(new Remote('seen-dl-test', 'http://127.0.0.1:9', () => undefined, { dataDir, weevbookDir: dataDir }).ghost()).toBe(false)
})
