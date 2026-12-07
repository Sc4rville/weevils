// The person's own layer in their vault (vault-custom.ts): sealed, nothing in clear, pushed when it changed, brought
// back once on a machine whose layer is empty, never over files that are there.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CUSTOM_REF, packLayer, syncCustom, unpackLayer } from './vault-custom.ts'
import { newKey } from './vault.ts'

let tmp: string
beforeEach(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-vault-custom-')) })
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }))

const git = (gitDir: string, ...args: string[]) => execFileSync('git', ['--git-dir', gitDir, ...args], { encoding: 'utf8' }).trim()
const put = (dir: string, rel: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true })
  fs.writeFileSync(path.join(dir, rel), text)
}
const SUNSET = "/* name: Sunset of Zorblax */\n:root[data-theme='my-sunset'] { --agent: #ff8a3d; }\n"

function machine(name: string, remote: string, key: Buffer) {
  return { staging: path.join(tmp, name, 'vault.git'), remote, key, dir: path.join(tmp, name, 'custom') }
}

describe('the layer in the vault', () => {
  it('packs only the files a layer may hold, in a fixed order; unpacks without overwriting', () => {
    const dir = path.join(tmp, 'a')
    put(dir, 'themes/my-sunset.css', SUNSET)
    put(dir, 'themes/dark.css', 'x')
    put(dir, 'style.css', '.a{}')
    put(dir, 'README.md', 'notes')
    const plain = packLayer(dir)!
    expect(Object.keys(JSON.parse(plain.toString()).files)).toEqual(['style.css', 'themes/my-sunset.css'])
    expect(packLayer(path.join(tmp, 'none'))).toBeNull()
    const to = path.join(tmp, 'b')
    put(to, 'style.css', '.mine{}')
    expect(unpackLayer(to, plain)).toEqual(['themes/my-sunset.css'])
    expect(fs.readFileSync(path.join(to, 'style.css'), 'utf8')).toBe('.mine{}')
    // A packed file naming a place outside the layer is not written.
    const evil = Buffer.from(JSON.stringify({ v: 1, files: { '../escape.css': Buffer.from('x').toString('base64'), 'themes/../../x.css': 'eA==' } }))
    expect(unpackLayer(to, evil)).toEqual([])
    expect(fs.existsSync(path.join(tmp, 'escape.css'))).toBe(false)
  })

  it('pushed when it changed, sealed, then brought back on a new machine whose layer is empty', async () => {
    const remote = path.join(tmp, 'vault-remote.git')
    git(remote.replace(/vault-remote\.git$/, ''), 'init', '-q', '--bare', remote)
    const key = newKey()
    const a = machine('laptop', remote, key)
    // Nothing yet anywhere: nothing pushed.
    expect(await syncCustom(a)).toEqual({ pushed: false, restored: [] })
    put(a.dir, 'themes/my-sunset.css', SUNSET)
    expect((await syncCustom(a)).pushed).toBe(true)
    // Unchanged: nothing sent.
    expect((await syncCustom(a)).pushed).toBe(false)
    const tip = git(remote, 'rev-parse', CUSTOM_REF)
    // Nothing in clear on the remote: no file name, no theme name.
    const blob = execFileSync('git', ['--git-dir', remote, 'cat-file', 'blob', `${tip}:u`])
    expect(blob.toString('latin1')).not.toMatch(/Zorblax|my-sunset|themes/)
    expect(git(remote, 'log', '-1', '--format=%an %ae %s', tip)).toBe('vault vault@weevils.invalid vault')
    // A change: a new commit on top of the previous one (the layer's past stays).
    put(a.dir, 'style.css', '.band { border-radius: 12px }')
    expect((await syncCustom(a)).pushed).toBe(true)
    expect(git(remote, 'rev-parse', `${CUSTOM_REF}^`)).toBe(tip)

    const b = machine('new-server', remote, key)
    const r = await syncCustom(b)
    expect(r.restored.sort()).toEqual(['style.css', 'themes/my-sunset.css'])
    expect(fs.readFileSync(path.join(b.dir, 'themes', 'my-sunset.css'), 'utf8')).toBe(SUNSET)
    // Once only: a layer emptied on purpose later is not brought back.
    fs.rmSync(path.join(b.dir, 'style.css'))
    fs.rmSync(path.join(b.dir, 'themes', 'my-sunset.css'))
    expect((await syncCustom(b)).restored).toEqual([])
    expect(fs.existsSync(path.join(b.dir, 'style.css'))).toBe(false)
  })

  it('a machine that already has its own layer keeps it and pushes it', async () => {
    const remote = path.join(tmp, 'vault-remote.git')
    git(tmp, 'init', '-q', '--bare', remote)
    const key = newKey()
    const a = machine('laptop', remote, key)
    put(a.dir, 'style.css', '.from-laptop{}')
    await syncCustom(a)
    const b = machine('server', remote, key)
    put(b.dir, 'style.css', '.from-server{}')
    const r = await syncCustom(b)
    expect(r.restored).toEqual([])
    expect(r.pushed).toBe(true)
    expect(fs.readFileSync(path.join(b.dir, 'style.css'), 'utf8')).toBe('.from-server{}')
  })

  it('the wrong vault key cannot read it back', async () => {
    const remote = path.join(tmp, 'vault-remote.git')
    git(tmp, 'init', '-q', '--bare', remote)
    const a = machine('laptop', remote, newKey())
    put(a.dir, 'style.css', '.a{}')
    await syncCustom(a)
    await expect(syncCustom(machine('other', remote, newKey()))).rejects.toThrow(/decrypt/)
  })
})
