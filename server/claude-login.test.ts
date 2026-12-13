import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import * as login from './claude-login.ts'

// A stand-in for « claude auth login --claudeai », as the real CLI 2.1 behaves without a terminal: the address inside an
// OSC 8 hyperlink, written in two pieces; the code read from stdin. A good code saves the login and the CLI lingers
// (it does not exit); a bad one fails like the real one.
const URL = 'https://claude.com/cai/oauth/authorize?code=true&client_id=c&response_type=code&redirect_uri=https%3A%2F%2Fplatform.claude.com%2Foauth%2Fcode%2Fcallback&code_challenge=abc&state=xyz'
const P = URL.replace(/%/g, "%%")
const FAKE = `#!/bin/sh
printf 'Opening browser to sign in…\\nIf the browser didn'"'"'t open, visit: \\033]8;;${P.slice(0, 60)}'
sleep 0.6
printf '${P.slice(60)}\\007${P}\\033]8;;\\007\\nPaste code here if prompted > '
read code
if [ "$code" = "good#xyz" ]; then echo '{"claudeAiOauth":{}}' > "$CREDS"; echo 'Login successful.'; sleep 30
else echo "Login failed: That code wasn't accepted."; exit 1; fi
`

const dirs: string[] = []
afterEach(() => {
  for (const d of dirs.splice(0)) {
    login.cancel(deps(d))
    fs.rmSync(d, { recursive: true, force: true })
  }
})

function deps(root: string): login.LoginDeps {
  const creds = path.join(root, 'creds.json')
  return { dir: path.join(root, 'claude-login'), bin: path.join(root, 'claude'), env: { ...process.env, CREDS: creds }, logged: () => fs.existsSync(creds) }
}
function setup() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-claude-login-'))
  dirs.push(root)
  fs.writeFileSync(path.join(root, 'claude'), FAKE, { mode: 0o755 })
  return root
}

describe('Claude Code sign-in driven by weevils', () => {
  it('reads the whole sign-in address out of the OSC 8 link, never a half-written one', () => {
    expect(login.loginUrl(`visit: \x1b]8;;${URL.slice(0, 60)}`)).toBe('')
    expect(login.loginUrl(`visit: \x1b]8;;${URL}\x07${URL}\x1b]8;;\x07\nPaste code here`)).toBe(URL)
  })

  // What Claude Code 2.1.346 really writes to a file (13 Dec 2026, a new machine of Yann's): the short form, which
  // claude.ai redirects to the long page with client, return address, PKCE challenge and state. Whole as it is.
  const SHORT = 'https://claude.ai/oauth/authorize?z-eLgM4mvhQXFhSBpBQ6LBGdpQrKYnRPoJo5CoLwxRueA'
  const LONG = 'https://claude.com/cai/oauth/authorize?code=true&client_id=9d1c250a-e61b-44d9-88ed-5944d1962f5e&response_type=code&redirect_uri=https%3A%2F%2Fplatform.claude.com%2Foauth%2Fcode%2Fcallback&scope=org%3Acreate_api_key+user%3Aprofile+user%3Ainference&code_challenge=eLgM4mvhQXFhSBpBQ6LBGdpQrKYnRPoJo5CoLwxRueA&code_challenge_method=S256&state=eLgM4mvhQXFhSBpBQ6LBGdpQrKYnRPoJo5CoLwxRueA'
  const wrap = (s: string, w: number) => s.match(new RegExp(`.{1,${w}}`, 'g'))!.join('\n')

  it('takes the short form Claude Code 2.1.346 prints as the whole address', () => {
    const out = `Opening browser to sign in…\nIf the browser didn't open, visit:\n${SHORT}\nPaste code here if prompted > `
    expect(login.loginUrl(out)).toBe(SHORT)
    expect(login.wholeLoginUrl(SHORT)).toBe(true)
    expect(login.wholeLoginUrl(LONG)).toBe(true)
    // Cut anywhere, neither is whole.
    expect(login.wholeLoginUrl(SHORT.slice(0, -1))).toBe(false)
    expect(login.wholeLoginUrl(LONG.slice(0, LONG.indexOf('&state=') + 20))).toBe(false)
    expect(login.wholeLoginUrl(LONG.slice(0, LONG.indexOf('&code_challenge')))).toBe(false)
  })

  it('joins an address a terminal cut at its width, at any width, never the prompt after it', () => {
    for (const w of [40, 63, 80, 100]) {
      for (const url of [LONG, SHORT]) {
        expect(login.loginUrl(`If the browser didn't open, visit:\n${wrap(url, w)}\nPaste code here if prompted > `)).toBe(url)
        // Padded to the width (a renderer that fills its lines), indented.
        expect(login.loginUrl(`visit:\n${wrap(url, w).split('\n').map((l) => `  ${l.padEnd(w)}`).join('\n')}\n\nPaste code here if prompted > `)).toBe(url)
      }
      // Started on the line of its label.
      const line = `visit: ${LONG}`
      expect(login.loginUrl(`${wrap(line, w)}\nPaste code here if prompted > `)).toBe(LONG)
    }
  })

  it('waits while a cut address is still being written, never gives half of it', () => {
    const lines = wrap(LONG, 80).split('\n')
    expect(login.loginUrl(`visit:\n${lines.slice(0, 2).join('\n')}`)).toBe('')
    expect(login.loginUrl(`visit:\n${lines.slice(0, 2).join('\n')}\n${lines[2].slice(0, 10)}`)).toBe('')
    expect(login.loginUrl(`visit:\n${lines.join('\n')}`)).toBe('')
    expect(login.loginUrl(`visit:\n${lines.join('\n')}\n`)).toBe(LONG)
  })

  it('leaves out colours, cursor moves, carriage returns and stray escapes around the address', () => {
    const out = `\x1b[?25l\x1b7Opening browser to sign in…\x1b8\r\x1b[2KIf the browser didn't open, visit:\r\n\x1b[1m\x1b[36m${SHORT}\x1b[39m\x1b[22m\x1b(B\r\nPaste code here if prompted > \x1b[?25h`
    expect(login.loginUrl(out)).toBe(SHORT)
    expect(login.loginUrl(`visit:\n\x1b[4m${wrap(LONG, 80).replace(/\n/g, '\x1b[0m\n\x1b[4m')}\x1b[0m\nPaste code here`)).toBe(LONG)
  })

  it('never joins a word to an address that is whole already', () => {
    expect(login.loginUrl(`visit:\n${SHORT}\nWaiting\n`)).toBe(SHORT)
    expect(login.loginUrl(`visit: ${LONG} (or copy it)\nnext\n`)).toBe(LONG)
    // Another address ending its line is never glued to the sign-in one under it.
    expect(login.loginUrl(`Help: https://code.claude.com/docs\n${SHORT}\nPaste code here if prompted > `)).toBe(SHORT)
  })

  it('hands the code to the same login after weevilsd restarted, and sees the login even if the CLI never exits', async () => {
    const root = setup()
    expect(await login.start(deps(root))).toBe(URL)
    // A new server process: nothing kept in memory, only the folder.
    const after = deps(root)
    expect(login.pending(after)?.url).toBe(URL)
    expect(await login.start(after)).toBe(URL) // a second tap gives the same page, not a new login
    expect(await login.submit(after, ' good#xyz \n')).toEqual({ ok: true })
    expect(login.pending(after)).toBeNull()
  }, 20_000)

  it('says why a wrong code failed, and a retry starts a fresh sign-in', async () => {
    const root = setup()
    await login.start(deps(root))
    const r = await login.submit(deps(root), 'bad#code')
    expect(r).toEqual({ ok: false, why: "That code wasn't accepted." })
    expect(await login.submit(deps(root), 'good#xyz')).toEqual({ ok: false, why: 'expired' })
    expect(await login.start(deps(root))).toBe(URL)
  }, 20_000)
})
