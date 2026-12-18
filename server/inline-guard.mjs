// Automatic questions can read, never delegate, approve, send or mutate. Fail closed.
import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export function inlineRefusal(tool, input) {
  if(tool==='mcp__weevils_state__read_state'&&input&&typeof input==='object'&&Object.keys(input).length===0)return null
  if (['Read', 'Grep', 'Glob', 'WebSearch', 'WebFetch'].includes(tool)) return null
  if (tool === 'Bash' && /^weevils (?:sessions|asks|decisions|status|read [a-zA-Z0-9_-]+(?: [0-9]+)?|recall [a-zA-Z0-9_-]+)\s*$/.test(input?.command ?? '')) return null
  return 'Automatic inline questions are read-only. Explain using verified reads; leave every action with the main conversation.' // i18n-ignore: model context
}
if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  let raw = ''
  process.stdin.on('data', (d) => raw += d).on('end', () => {
    try {
      const e = JSON.parse(raw)
      const why = inlineRefusal(e.tool_name, e.tool_input)
      process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: why ? 'deny' : 'allow', permissionDecisionReason: why ?? 'verified read' } }))
    } catch { process.exit(2) }
  })
}
