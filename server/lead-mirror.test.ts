// The live mirror of the core's state (docs/project/core-everywhere.md): what is sent, what never is, a follower that
// takes nothing from an older term, and the promotion that puts the mirror in place without losing anything.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { delta, fleetEnv, mergeState, MirrorSink, pack, promote, walk } from './lead-mirror.ts'

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'mirror-'))
const put = (dir: string, rel: string, text: string, mtime?: number) => {
  const f = path.join(dir, rel)
  fs.mkdirSync(path.dirname(f), { recursive: true })
  fs.writeFileSync(f, text)
  if (mtime) fs.utimesSync(f, new Date(mtime), new Date(mtime))
}

function leaderState() {
  const data = tmp()
  const conf = tmp()
  put(data, 'foryou.json', '{"posts":[1]}')
  put(data, 'boss/ledger.json', '{"asks":[]}')
  put(data, 'state.json', JSON.stringify({ hooks: { a: 'vps-session' }, titles: { s1: 'One' }, archived: ['x'] }))
  // never mirrored: kept elsewhere, or this machine's own
  put(data, 'hub.git/HEAD', 'ref')
  put(data, 'weevbook/x', 'y')
  put(data, 'local-token', 'X-Weevils-Local: aa')
  put(data, 'machine-id', 'vps')
  put(data, 'run/hub-forward', '4199')
  put(data, 'boss/ledger.json.lock', '')
  put(conf, 'env', 'OPENAI_API_KEY=sk-1\nWEEVILS_PORT=4179\nWEEVILS_REMOTES=pc=http://127.0.0.1:4193\n# a comment\nWEEVILS_USER_NAME=Ada\n')
  put(conf, 'secret', 'code-123')
  return { data, conf }
}

describe('what is mirrored', () => {
  it('walks the state, never the weevbook, the hub, nor this machine’s own files', () => {
    const { data, conf } = leaderState()
    expect(Object.keys(walk(data, conf)).sort()).toEqual(['config/env', 'config/secret', 'data/boss/ledger.json', 'data/foryou.json', 'data/state.json'])
  })

  it('shares the settings without this machine’s own lines', () => {
    expect(fleetEnv('OPENAI_API_KEY=sk-1\nWEEVILS_PORT=4179\nWEEVILS_LEAD=1\nWEEVILS_MACHINE=vps\n# x\nWEEVILS_USER_NAME=Ada')).toBe('OPENAI_API_KEY=sk-1\nWEEVILS_USER_NAME=Ada')
  })

  it('sends what differs, oldest first, a push at a time', () => {
    const mine = { a: { size: 10, mtime: 3, mode: 0o600 }, b: { size: 10, mtime: 1, mode: 0o600 }, c: { size: 10, mtime: 2, mode: 0o600 } }
    const d = delta(mine, { a: { size: 10, mtime: 3, mode: 0o600 }, z: { size: 1, mtime: 1, mode: 0o600 } }, 15)
    expect(d).toEqual({ send: ['b'], gone: ['z'], full: false })
    expect(delta(mine, {}, 100)).toEqual({ send: ['b', 'c', 'a'], gone: [], full: true })
  })
})

describe('the follower', () => {
  it('rebuilds the leader’s files, times included, and removes what the leader removed', () => {
    const { data, conf } = leaderState()
    const sink = new MirrorSink(tmp())
    const all = walk(data, conf)
    const p = pack(Object.keys(all), [], data, conf)
    expect(sink.apply(p.body, 1, 'vps')).toEqual({ ok: true, files: 5 })
    expect(fs.readFileSync(path.join(sink.root, 'data/boss/ledger.json'), 'utf8')).toBe('{"asks":[]}')
    expect(fs.readFileSync(path.join(sink.root, 'config/env'), 'utf8')).not.toContain('WEEVILS_PORT')
    // Nothing differs any more, by the follower's own list.
    expect(delta(walk(data, conf), sink.manifest())).toMatchObject({ send: [], gone: [] })
    fs.rmSync(path.join(data, 'foryou.json'))
    const d = delta(walk(data, conf), sink.manifest())
    expect(d.gone).toEqual(['data/foryou.json'])
    sink.apply(pack(d.send, d.gone, data, conf).body, 1, 'vps')
    expect(fs.existsSync(path.join(sink.root, 'data/foryou.json'))).toBe(false)
    // Read again from disk: the same list (a restart of the follower keeps it).
    expect(new MirrorSink(path.dirname(sink.root)).manifest()).toEqual(sink.manifest())
  })

  it('takes nothing from an older term, nor a path outside its folder', () => {
    const { data, conf } = leaderState()
    const sink = new MirrorSink(tmp())
    sink.apply(pack(['data/foryou.json'], [], data, conf).body, 5, 'pc')
    expect(sink.apply(pack(['data/state.json'], [], data, conf).body, 4, 'vps')).toMatchObject({ ok: false, why: 'stale-term' })
    const evil = zlib.gzipSync(Buffer.from(`${JSON.stringify({ p: 'data/../../x', n: 1, t: 1 })}\nx`))
    expect(() => sink.apply(evil, 6, 'pc')).toThrow(/unsafe/)
    const evil2 = zlib.gzipSync(Buffer.from(`${JSON.stringify({ p: 'config/env2', n: 1, t: 1 })}\nx`))
    expect(() => sink.apply(evil2, 6, 'pc')).toThrow(/unsafe/)
  })
})

describe('promotion', () => {
  it('puts the mirror in place, keeps this machine’s own files and hooks, sets aside what the leader did not have', () => {
    const { data, conf } = leaderState()
    const sink = new MirrorSink(tmp())
    sink.apply(pack(Object.keys(walk(data, conf)), [], data, conf).body, 2, 'vps')
    const mine = tmp()
    const myConf = tmp()
    put(mine, 'local-token', 'X-Weevils-Local: bb')
    put(mine, 'foryou.json', '{"posts":[]}')
    put(mine, 'stale.json', 'old')
    put(mine, 'state.json', JSON.stringify({ hooks: { b: 'pc-session' }, titles: { s2: 'Two' } }))
    put(myConf, 'env', 'WEEVILS_PORT=4179\n')
    put(myConf, 'secret', 'pc-code')
    const r = promote(sink, mine, myConf, 42)
    expect(r.displaced).toBe(1)
    expect(fs.readFileSync(path.join(mine, 'foryou.json'), 'utf8')).toBe('{"posts":[1]}')
    expect(fs.readFileSync(path.join(mine, 'boss/ledger.json'), 'utf8')).toBe('{"asks":[]}')
    expect(fs.readFileSync(path.join(mine, 'local-token'), 'utf8')).toBe('X-Weevils-Local: bb')
    expect(fs.readFileSync(path.join(mine, 'lead/displaced/42/stale.json'), 'utf8')).toBe('old')
    expect(JSON.parse(fs.readFileSync(path.join(mine, 'state.json'), 'utf8'))).toEqual({ hooks: { b: 'pc-session' }, titles: { s1: 'One', s2: 'Two' }, archived: ['x'] })
    expect(fs.readFileSync(path.join(myConf, 'fleet.env'), 'utf8')).toContain('OPENAI_API_KEY=sk-1')
    expect(fs.readFileSync(path.join(myConf, 'env'), 'utf8')).toBe('WEEVILS_PORT=4179\n')
    expect(fs.readFileSync(path.join(myConf, 'secret'), 'utf8')).toBe('code-123')
    expect(fs.readFileSync(path.join(myConf, 'secret.before-lead-42'), 'utf8')).toBe('pc-code')
  })

  it('merges the state file: our hooks, every title', () => {
    expect(mergeState({ hooks: 1, titles: { a: 'x', b: 'y' } }, { hooks: 2, titles: { b: 'z' }, cuts: [] })).toEqual({ hooks: 1, titles: { a: 'x', b: 'z' }, cuts: [] })
  })
})
