import { spawn } from 'node:child_process'
import type { ConnectionStep } from '../shared/connections.ts'

type Device = 'codex' | 'github'
type Challenge = Extract<ConnectionStep, { kind: 'device' }>

export function challenge(tool: Device, output: string): Challenge | undefined {
  const clean = output.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '')
  const url = (tool === 'github' ? /https:\/\/github\.com\/login\/device(?=\s|$)/ :
    /https:\/\/auth\.openai\.com\/(?:codex\/)?device(?=\s|$)/).exec(clean)?.[0]
  const code = /\b([A-Z0-9]{4}-[A-Z0-9]{4,8})(?=\s|$)/.exec(clean)?.[1]
  if (url && code) return { kind: 'device', url, code }
}

// Only the CLI talks to the issuer and stores credentials. Output may include secrets.
export function deviceLogin(tool: Device, bin: string, env: NodeJS.ProcessEnv, signal: AbortSignal, show: (c: Challenge) => void): Promise<boolean> {
  const args = tool === 'codex' ? ['login', '--device-auth'] :
    ['auth', 'login', '--hostname', 'github.com', '--git-protocol', 'https', '--web', '--scopes', 'workflow']
  if (tool === 'github') {
    delete env.GH_TOKEN
    delete env.GITHUB_TOKEN
  }
  return new Promise(resolve => {
    const child = spawn(bin, args, { env: { ...env, BROWSER: 'true', GH_BROWSER: 'true' }, signal, stdio: ['ignore', 'pipe', 'pipe'] })
    let output = '', shown = false
    const timer = setTimeout(() => child.kill(), 30_000)
    const collect = (chunk: Buffer) => {
      if (shown) return
      output = (output + chunk.toString()).slice(-8192)
      const next = challenge(tool, output)
      if (!next) return
      clearTimeout(timer)
      shown = true
      show(next)
    }
    child.stdout.on('data', collect)
    child.stderr.on('data', collect)
    child.once('error', () => { clearTimeout(timer); resolve(false) })
    child.once('close', code => { clearTimeout(timer); resolve(code === 0) })
  })
}
