// The person's own files, opened from their column (server/own-files.ts): what opens, what shows its names only, what
// shows nothing but its name, and that nothing outside their folders ever opens.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { MASK, maskSettings, ownFileKind, ownFileList, ownOverview, readOwnFile, serviceOfKey } from './own-files.ts'

const KEY = 'not-a-real-value-0123456789' // public-guard:allow (a deliberate fake)

function folder() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-ownf-'))
  const config = path.join(root, 'config')
  const put = (rel: string, body: string | Buffer) => {
    fs.mkdirSync(path.dirname(path.join(config, rel)), { recursive: true })
    fs.writeFileSync(path.join(config, rel), body)
  }
  put('env', `# My keys\nOPENAI_API_KEY=${KEY}\nWEEVILS_LANG="fr"\nEMPTY=\n# OLD_KEY=${KEY}\n# pasted ${KEY} here\n${KEY}\nexport TOKEN='x'\n`)
  put('env.bak-2026-11-09', `GEMINI_API_KEY=${KEY}\n`)
  put('service.conf', 'WEEVILS_ROLE=main\n')
  put('memory.json', '{"items":[]}')
  put('public-guard.txt', 'my-domain.example\n')
  put('avatar.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0]))
  put('secret', KEY)
  put('vault.key', KEY)
  put('vault-deploy', `ssh key ${KEY}\n`)
  put('vault-deploy.pub', 'ssh-ed25519 AAAA')
  put('vault-recovery.txt', KEY)
  put('vapid.json', `{"privateKey":"${KEY}"}`)
  put('remotes/pc.token', KEY)
  put('custom/style.css', 'body { color: red }\n')
  put('custom/themes/my-dusk.css', "/* name: Dusk */\n[data-theme='my-dusk'] { --agent: #123 }\n")
  put('custom/.git/config', `url = https://x:${KEY}@github.com/a/b`)
  fs.writeFileSync(path.join(root, 'outside.txt'), KEY)
  fs.symlinkSync(path.join(root, 'outside.txt'), path.join(config, 'custom', 'link.css'))
  return { root, config, custom: path.join(config, 'custom') }
}

describe('the person\'s own files', () => {
  it('lists their config folder and their layer, never a .git folder or a link', () => {
    const d = folder()
    const files = ownFileList(d)
    expect(files).toContain('env')
    expect(files).toContain('remotes/pc.token')
    expect(files).toContain('custom/themes/my-dusk.css')
    expect(files.some((f) => f.includes('.git'))).toBe(false)
    expect(files).not.toContain('custom/link.css')
  })

  it('lists their layer under « custom » when it lives elsewhere', () => {
    const d = folder()
    const elsewhere = path.join(d.root, 'layer')
    fs.mkdirSync(elsewhere)
    fs.writeFileSync(path.join(elsewhere, 'style.css'), 'a {}')
    const files = ownFileList({ config: d.config, custom: elsewhere })
    expect(files).toContain('custom/style.css')
    expect(files).not.toContain('custom/themes/my-dusk.css')
    expect(readOwnFile('custom/style.css', { config: d.config, custom: elsewhere }).content).toBe('a {}')
  })

  it('shows a settings file with its names only', () => {
    const d = folder()
    const env = readOwnFile('env', d)
    expect(env.masked).toBe(true)
    expect(env.content).not.toContain(KEY)
    expect(env.content).not.toContain('fr')
    expect(env.content.split('\n')).toEqual([
      '# My keys', `OPENAI_API_KEY=${MASK}`, `WEEVILS_LANG=${MASK}`, 'EMPTY=', `# OLD_KEY=${MASK}`, `# pasted ${MASK} here`, MASK, `export TOKEN=${MASK}`, '',
    ])
    expect(readOwnFile('env.bak-2026-11-09', d).content).toBe(`GEMINI_API_KEY=${MASK}\n`)
    expect(readOwnFile('service.conf', d).content).toBe(`WEEVILS_ROLE=${MASK}\n`)
  })

  it('shows only the name of a key, and of any file it does not know', () => {
    const d = folder()
    for (const f of ['secret', 'vault.key', 'vault-deploy', 'vault-deploy.pub', 'vault-recovery.txt', 'vapid.json', 'remotes/pc.token']) {
      const r = readOwnFile(f, d)
      expect(r.hidden, f).toBe(true)
      expect(r.content, f).toBe('')
    }
    expect(ownFileKind('something-new.json')).toBe('secret')
    expect(ownFileKind('remotes/notes.txt')).toBe('secret')
    expect(ownFileKind('custom/themes/my-key.pem')).toBe('secret')
  })

  it('opens what is theirs to read', () => {
    const d = folder()
    expect(readOwnFile('memory.json', d).content).toBe('{"items":[]}')
    expect(readOwnFile('public-guard.txt', d).content).toBe('my-domain.example\n')
    expect(readOwnFile('custom/themes/my-dusk.css', d).content).toContain('my-dusk')
    expect(readOwnFile('avatar.png', d).binary).toBe(true)
  })

  it('opens nothing outside their folders', () => {
    const d = folder()
    for (const bad of ['../outside.txt', '/etc/passwd', 'custom/../../outside.txt', 'custom/link.css', 'custom/.git/config', '', 'custom', 'remotes']) {
      expect(() => readOwnFile(bad, d), bad).toThrow()
    }
  })

  it('masks a key pasted anywhere in a settings file', () => {
    expect(maskSettings('NAME = value')).toBe(`NAME =${MASK}`)
    expect(maskSettings('# see https://example.com/docs for it')).toBe('# see https://example.com/docs for it')
    expect(maskSettings(`random ${KEY}`)).toBe(MASK)
  })
})

describe('their weevils\' code, on anyone\'s install but the author\'s', () => {
  const code = () => {
    const d = folder()
    const dir = path.join(d.root, 'checkout')
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true })
    const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' }
    const git = (...a: string[]) => execFileSync('git', ['-C', dir, ...a], { env, stdio: 'ignore' })
    git('init', '-q')
    fs.writeFileSync(path.join(dir, 'src', 'logo.svg'), '<svg/>')
    fs.writeFileSync(path.join(dir, '.gitignore'), 'node_modules\n')
    fs.mkdirSync(path.join(dir, 'node_modules', 'x'), { recursive: true })
    fs.writeFileSync(path.join(dir, 'node_modules', 'x', 'i.js'), '')
    git('add', '-A')
    // A file their agent added, not committed yet: theirs, so shown.
    fs.writeFileSync(path.join(dir, 'src', 'mine.css'), 'a{}')
    fs.writeFileSync(path.join(dir, 'install.env'), `KEY=${KEY}\n`)
    return { ...d, code: dir }
  }
  it('lists the checkout as « weevils/ »: what git holds and their new files, never node_modules or .git', () => {
    const d = code()
    const files = ownFileList(d)
    expect(files).toContain('weevils/src/logo.svg')
    expect(files).toContain('weevils/src/mine.css')
    expect(files.some((f) => f.startsWith('weevils/node_modules') || f.includes('.git/'))).toBe(false)
    expect(files).toContain('env')
    expect(ownFileList({ config: d.config, custom: d.custom })).not.toContain('weevils/src/logo.svg')
  })
  it('opens its code, a settings file in it with its names only, nothing outside it', () => {
    const d = code()
    expect(readOwnFile('weevils/src/logo.svg', d).content).toBe('<svg/>')
    expect(readOwnFile('weevils/install.env', d).content).toBe(`KEY=${MASK}\n`)
    expect(() => readOwnFile('weevils/../outside.txt', d)).toThrow()
    expect(() => readOwnFile('weevils/src/logo.svg', { config: d.config, custom: d.custom })).toThrow()
  })
})

describe('« Your setup »: the folder as plain facts', () => {
  it('names the services a key was saved for, never a value, never weevils’ own settings', () => {
    expect(['OPENAI_API_KEY', 'RUNPOD_API_KEY', 'CONTABO_ROOT_TOKEN', 'HOSTINGER_API_TOKEN', 'GH_TOKEN', 'VERCEL_TOKEN'].map(serviceOfKey)).toEqual(['OpenAI', 'RunPod', 'Contabo', 'Hostinger', 'GitHub', 'Vercel'])
    expect(['WEEVILS_MAIL_PASSWORD', 'WEEVILS_PORT', 'CARTESIA_VOICE_ID', 'WEEVILS_LANG'].map(serviceOfKey)).toEqual([null, null, null, null])
  })

  it('counts memory and guard lines, lists keys from the settings in use only (no backup, no empty, no note)', () => {
    const { config, custom } = folder()
    fs.writeFileSync(path.join(config, 'memory.json'), '{"items":[{"t":"a"},{"t":"b"}]}')
    fs.writeFileSync(path.join(config, 'public-guard.txt'), '# a note\nmy-domain.example\n\nmy-name\n')
    const o = ownOverview({ config, custom })
    expect(o.memory).toBe(2)
    expect(o.guard).toBe(2)
    // env holds OPENAI_API_KEY (set), EMPTY= and a commented OLD_KEY; GEMINI_API_KEY sits only in a backup.
    expect(o.keys).toEqual(['OpenAI'])
    expect(JSON.stringify(o)).not.toContain(KEY)
    expect(o.files).toBe(ownFileList({ config, custom }).length)
    expect(o.code).toBe(false)
  })
})
