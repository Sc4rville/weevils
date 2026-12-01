// install.sh, a new install with no way in of its own: it asks nothing, takes its address for the phone from the weevils
// relay (claim_address, through weevilsd), opens weevils in this computer's browser (open_browser) and never prints
// the access code on a line of its own. The functions alone, run under bash with stand-ins.
import { execFile, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const src = fs.readFileSync(path.join(import.meta.dirname, '..', 'install.sh'), 'utf8')
const fnOf = (name: string) => new RegExp(`^${name}\\(\\) \\{\\n[\\s\\S]*?\\n\\}\\n`, 'm').exec(src)?.[0] ?? ''
const finish = fnOf('finish')
const configure = fnOf('configure')
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-phone-'))
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

describe('claim_address', () => {
  const seen: { token?: string; body?: string }[] = []
  let answer = { status: 200, body: '{"handle":"alex","url":"https://alex.tryweevils.example"}' }
  let port = 0
  const server = http.createServer((req, res) => {
    let body = ''
    req.on('data', (c) => (body += c))
    req.on('end', () => {
      seen.push({ token: req.headers['x-weevils-local'] as string | undefined, body })
      res.writeHead(answer.status, { 'content-type': 'application/json' }).end(answer.body)
    })
  })
  beforeAll(() => new Promise<void>((r) => server.listen(0, '127.0.0.1', () => ((port = (server.address() as { port: number }).port), r()))))
  afterAll(() => new Promise<void>((r) => server.close(() => r())))

  // Run without blocking this process: the stand-in weevilsd answers from it.
  const claim = (home: string) =>
    new Promise<string>((resolve) => execFile('/bin/bash', ['-c', `${fnOf('claim_address')}\nclaim_address ${port}`], { env: { PATH: process.env.PATH, HOME: home }, encoding: 'utf8' }, (_e, out) => resolve(out)))
  const home = (token: boolean) => {
    const h = fs.mkdtempSync(path.join(dir, 'home-'))
    fs.mkdirSync(path.join(h, '.local/share/weevils'), { recursive: true })
    if (token) fs.writeFileSync(path.join(h, '.local/share/weevils/local-token'), 'X-Weevils-Local: 0123abcd\n')
    return h
  }

  it('is in install.sh', () => expect(fnOf('claim_address')).toContain('/api/address/claim'))

  it('asks weevilsd with the machine’s local token and prints the address once it is there', async () => {
    expect(await claim(home(true))).toBe('https://alex.tryweevils.example')
    expect(seen.at(-1)).toEqual({ token: '0123abcd', body: '{"handle":""}' })
  })

  it('prints nothing when the relay is out of reach, or without a local token', async () => {
    answer = { status: 503, body: '{"ok":false,"error":"unreachable"}' }
    expect(await claim(home(true))).toBe('')
    answer = { status: 200, body: '{"handle":"alex","url":"https://alex.tryweevils.example"}' }
    const n = seen.length
    expect(await claim(home(false))).toBe('')
    expect(seen.length).toBe(n)
  })
})

describe('open_browser', () => {
  const open = (o: { os: string; env?: Record<string, string>; tty?: boolean }) => {
    const bin = fs.mkdtempSync(path.join(dir, 'bin-'))
    const log = path.join(bin, 'opened')
    for (const t of ['open', 'xdg-open', 'wslview']) fs.writeFileSync(path.join(bin, t), `#!/bin/sh\necho "${t} $1" >>'${log}'\n`, { mode: 0o755 })
    const body = `OS=${o.os} IS_WSL=0\n${fnOf('open_browser')}\nif open_browser 'https://alex.example/#k=abc'; then echo yes; else echo no; fi; sleep 0.3`
    const env = { PATH: `${bin}:/usr/bin:/bin`, ...(o.env ?? {}) }
    // A terminal on stdout (script gives one), as when a person pastes the line; else stdout goes to a file or a pipe.
    const r = o.tty === false
      ? spawnSync('/bin/bash', ['-c', body], { env, encoding: 'utf8' })
      : (fs.writeFileSync(path.join(bin, 'run.sh'), body), spawnSync('script', ['-qec', `/bin/bash ${path.join(bin, 'run.sh')}`, '/dev/null'], { env, encoding: 'utf8', input: '', timeout: 20_000 }))
    return { said: r.stdout.trim().split(/\s+/).at(-1), opened: fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim() : '' }
  }
  const hasScript = spawnSync('sh', ['-c', 'command -v script'], { encoding: 'utf8' }).status === 0

  it.runIf(hasScript)('opens the link on a Mac and on a Linux desktop, at a terminal of its own', () => {
    expect(open({ os: 'Darwin' })).toEqual({ said: 'yes', opened: 'open https://alex.example/#k=abc' })
    expect(open({ os: 'Linux', env: { DISPLAY: ':0' } })).toEqual({ said: 'yes', opened: 'xdg-open https://alex.example/#k=abc' })
  })

  it.runIf(hasScript)('never over SSH, on a server with no screen, when asked not to, or with no terminal', () => {
    expect(open({ os: 'Darwin', env: { SSH_CONNECTION: '1.2.3.4 5 6.7.8.9 22' } })).toEqual({ said: 'no', opened: '' })
    expect(open({ os: 'Linux' })).toEqual({ said: 'no', opened: '' })
    expect(open({ os: 'Darwin', env: { WEEVILS_NO_BROWSER: '1' } })).toEqual({ said: 'no', opened: '' })
    expect(open({ os: 'Darwin', tty: false })).toEqual({ said: 'no', opened: '' })
  })
})

describe('a new install, as a person sees it', () => {
  it('asks no question: no first name, no domain (both still options)', () => {
    expect(configure).not.toMatch(/\$\(ask |confirm "/)
    expect(src).not.toMatch(/^(EN|FR)_ask_(name|domain)=/m)
    expect(configure).toContain('[ -z "$NAME" ] || cfg set WEEVILS_USER_NAME "$NAME"')
  })

  it('takes its address for the phone only when new, with no way in of its own and no --no-link', () => {
    expect(finish).toContain('if [ "$FRESH_CONF" = 1 ] && [ "$NO_LINK" = 0 ] && [ -z "$DOMAIN" ] && [ "$LAN" = 0 ] && [ -z "$("$svc" config get WEEVILS_PUBLIC_URL)" ]; then')
    expect(finish.indexOf('claim_address "$port"')).toBeLessThan(finish.indexOf('if [ -n "$DOMAIN" ]; then url=https://$DOMAIN mode=public'))
    expect(src).toContain('--no-link) NO_LINK=1 ;;')
    expect(src).toMatch(/case "\$\{WEEVILS_LINK:-\}" in \[Oo\]\[Ff\]\[Ff\]\) NO_LINK=1 ;; esac/)
    // A secondary machine never gets there (finish returns before), nor does a re-run (FRESH_CONF stays 0).
    expect(finish.indexOf('summary ok\n    return 0')).toBeLessThan(finish.indexOf('claim_address'))
  })

  it('ends without the code on a line of its own, without the technical ways in, and opens the browser', () => {
    const person = finish.slice(finish.indexOf('  else\n    # A person: little to read.'))
    expect(person).toContain('open_browser "$url/#k=$code"')
    expect(person).not.toMatch(/\$\(t code\)|via_domain|via_tailscale|via_lan|via_tunnel|t next\b|try_write|have_projects/)
    expect(finish).not.toContain('"$(t code)" "$B$M" "$code"')
  })

  it('a new access code is 144 random bits (installer and server alike)', () => {
    expect(src).toContain("head -c 18 /dev/urandom | base64 | tr '+/' '-_' | tr -d '=\\n' >\"$secret\"")
    const index = fs.readFileSync(path.join(import.meta.dirname, '..', 'server', 'index.ts'), 'utf8')
    expect(index).toContain("crypto.randomBytes(18).toString('base64url'), { mode: 0o600 }")
  })
})
