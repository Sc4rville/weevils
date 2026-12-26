import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import fs from 'node:fs'
import { homedir } from 'node:os'
import { parseEnv } from 'node:util'
import { disposable, out, root } from './live.mjs'

disposable()
const secret = parseEnv(fs.readFileSync(homedir() + '/.config/weevils/env','utf8')).CLAUDE_CODE_OAUTH_TOKEN
fs.mkdirSync(out, { recursive: true })
export async function opus(role,prompt) {
  const folder = root + '/profile-' + role
  fs.mkdirSync(folder, { recursive: true, mode: 0o700 })
  if (!secret) fs.copyFileSync(homedir() + '/.claude/.credentials.json', folder + '/.credentials.json')
  const env = {
    PATH: process.env.PATH, HOME: homedir(), CLAUDE_CONFIG_DIR: folder, LANG: 'en_US.UTF-8',
    ...(secret ? { CLAUDE_CODE_OAUTH_TOKEN: secret } : {}),
    ...Object.fromEntries(['RUNNER_ENVIRONMENT','GITHUB_EVENT_NAME','GITHUB_REF'].filter(k => process.env[k]).map(k => [k,process.env[k]]))
  }
  const mcp = { mcpServers: { playwright: { command: process.execPath, args: [root + '/eyes.mjs', role] } } }
  const { stdout } = await promisify(execFile)('claude', ['-p', prompt, '--model', 'opus', '--effort', 'low',
      '--no-session-persistence', '--output-format', 'json', '--tools', '', '--strict-mcp-config',
      '--mcp-config', JSON.stringify(mcp), '--allowedTools', 'mcp__playwright', '--permission-mode', 'dontAsk',
      '--max-turns', '19'], { cwd: folder, env, timeout: 420000, maxBuffer: 1500000 })
  const reply = JSON.parse(stdout)
  const verified = Object.keys(reply.modelUsage || {}).some(m => /opus/i.test(m))
  if (!verified || reply.is_error) throw Error()
  return reply.result.trim()
}
