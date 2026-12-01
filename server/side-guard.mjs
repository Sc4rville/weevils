#!/usr/bin/env node
// A session's side talk is read-only (server/session-talks.ts): its fork of the agent runs in the same folder as the
// main conversation, which may be writing there at that very moment. Claude Code runs this file before every tool
// call of the fork (a PreToolUse hook given with --settings, so the fork keeps the main conversation's tools and its
// prompt cache): reading, searching, looking things up and read-only commands go; anything that could change a file,
// the repo, the machine or the outside world is refused, with a reason the agent reads and passes on. Any doubt, any
// error: refused. (Codex forks get the same from Codex's own read-only sandbox.)

/** Tools that only read or think. */
const READ_TOOLS = new Set(['Read', 'Grep', 'Glob', 'LS', 'WebFetch', 'WebSearch', 'TodoWrite', 'TodoRead', 'Task', 'Agent', 'ToolSearch', 'BashOutput', 'ListMcpResourcesTool', 'ReadMcpResourceTool', 'Skill'])

/** Commands that only read (each part of a pipeline or a chain must be one). */
const READ_CMDS = new Set(['ls', 'cat', 'head', 'tail', 'wc', 'grep', 'egrep', 'fgrep', 'rg', 'ag', 'tree', 'stat', 'file', 'du', 'df', 'pwd', 'echo', 'printf', 'which', 'type', 'realpath', 'readlink', 'dirname', 'basename', 'date', 'whoami', 'uname', 'hostname', 'id', 'sort', 'uniq', 'cut', 'tr', 'column', 'jq', 'diff', 'cmp', 'comm', 'nl', 'od', 'xxd', 'hexdump', 'strings', 'md5sum', 'sha1sum', 'sha256sum', 'ps', 'pgrep', 'uptime', 'free', 'true', 'false', 'test', '[', 'seq', 'fold', 'fmt', 'rev', 'tac', 'paste', 'join', 'expand', 'less', 'more', 'zcat', 'lsof', 'ss', 'nproc', 'printenv', 'cd'])
/** git's reading subcommands; a few more go only in their listing form (below). */
const GIT_READ = new Set(['log', 'show', 'diff', 'status', 'blame', 'rev-parse', 'ls-files', 'ls-tree', 'grep', 'describe', 'shortlog', 'cat-file', 'merge-base', 'whatchanged', 'count-objects', 'name-rev', 'for-each-ref', 'rev-list', 'show-ref', 'check-ignore', 'diff-tree', 'help', 'version'])
/** weevils' reading commands (weevils send, do, post… act: not here). */
const WEEVILS_READ = new Set(['read', 'sessions', 'recall', 'decisions', 'asks', 'projects', 'project', 'help', 'captures', 'trace', 'goals', 'status'])

const words = (seg) => seg.trim().split(/\s+/).filter(Boolean).map((w) => w.replace(/^['"]|['"]$/g, ''))

function gitReads(args) {
  let i = 0
  // Options before the subcommand: -C <dir>, -c k=v, --no-pager, --git-dir=…
  while (i < args.length && args[i].startsWith('-')) i += args[i] === '-C' || args[i] === '-c' ? 2 : 1
  const sub = args[i]
  const rest = args.slice(i + 1)
  if (!sub) return true
  if (GIT_READ.has(sub)) return !rest.some((a) => a === '--output' || a.startsWith('--output=') || a === '--ext-diff')
  if (sub === 'branch' || sub === 'tag') return rest.every((a) => a.startsWith('-') && /^(-l|--list|-a|--all|-r|--remotes|-v|-vv|--verbose|--contains|--merged|--no-merged|--sort=.*|--format=.*|--show-current|--points-at)$/.test(a))
  if (sub === 'remote') return rest.length === 0 || (rest.length === 1 && rest[0] === '-v') || rest[0] === 'show' || rest[0] === 'get-url'
  if (sub === 'config') return rest.some((a) => /^(--get|--get-all|--get-regexp|-l|--list)$/.test(a))
  if (sub === 'stash' || sub === 'worktree') return rest[0] === 'list' || (sub === 'stash' && rest[0] === 'show')
  if (sub === 'reflog') return rest.length === 0 || rest[0] === 'show' || rest[0].startsWith('-')
  return false
}

/** One command (no chain, no pipe): does it only read? */
function readsOnly(seg) {
  let w = words(seg)
  // Harmless prefixes: variables for this command, a time limit, a lower priority.
  while (w.length && (/^[A-Za-z_][A-Za-z0-9_]*=/.test(w[0]) || w[0] === 'nice' || w[0] === 'time')) w = w.slice(1)
  if (w[0] === 'timeout') w = w.slice(2)
  if (!w.length) return true
  const cmd = w[0].split('/').pop()
  const args = w.slice(1)
  if (cmd === 'git') return gitReads(args)
  if (cmd === 'weevils') return args.length === 0 || WEEVILS_READ.has(args[0])
  if (cmd === 'find') return !args.some((a) => /^-(delete|exec|execdir|ok|okdir|fprint|fprint0|fprintf|fls)$/.test(a))
  if (cmd === 'sed') return !args.some((a) => /^(-i|--in-place)/.test(a) || /^-[a-zA-Z]*i/.test(a)) && !/(^|[;}\s])w\s/.test(args.join(' '))
  if (cmd === 'awk' || cmd === 'gawk') return !/system\s*\(|\|\s*"|getline/.test(seg)
  if (cmd === 'curl') return !args.some((a) => /^(-o|-O|--output|--remote-name|-X|--request|-d|--data.*|-F|--form|-T|--upload-file|-K|--config)$/.test(a) || /^-[a-zA-Z]*[oOdFTX]/.test(a))
  if (cmd === 'gh') return ['view', 'list', 'diff', 'checks', 'status'].includes(args[1] ?? '') && args[0] !== 'api'
  if (cmd === 'npm') return ['ls', 'list', 'view', 'outdated', 'why', 'explain'].includes(args[0] ?? '')
  return READ_CMDS.has(cmd)
}

/** A whole shell command: every part only reads, nothing written by a redirection, nothing run by a substitution. */
export function bashReadsOnly(command) {
  const c = String(command ?? '')
  if (!c.trim()) return true
  if (/\$\(|`|<\(|>\(/.test(c)) return false
  // Output sent nowhere or merged is fine; any other « > » writes a file.
  const bare = c.replace(/\d?>&\d/g, ' ').replace(/(&|\d)?>>?\s*\/dev\/null/g, ' ')
  if (/>/.test(bare)) return false
  if (/(^|[^&|])&([^&>]|$)/.test(bare)) return false // backgrounded: it would outlive the turn
  return bare.split(/&&|\|\||;|\||\n/).every(readsOnly)
}

/** The decision for one tool call: null when it may go, else the reason it is refused. */
export function refusal(tool, input) {
  if (READ_TOOLS.has(tool)) return null
  if (tool === 'Bash' && bashReadsOnly(input?.command)) return null
  return 'This is a read-only side talk beside the main conversation, which may be changing these same files right now: nothing can be changed from here (no edits, writes, commits, installs, messages or state-changing commands). Read and explain; for a change, say exactly what you would do, so the person can send it to the main conversation.' // i18n-ignore: model context, never shown
}

const deny = (reason) => process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } }))
const allow = () => process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'allow', permissionDecisionReason: 'read-only side talk' } }))

if (import.meta.url === `file://${process.argv[1]}`) {
  let raw = ''
  process.stdin.on('data', (d) => (raw += d)).on('end', () => {
    try {
      const e = JSON.parse(raw)
      const why = refusal(String(e.tool_name ?? ''), e.tool_input ?? {})
      if (why) deny(why)
      else allow()
    } catch {
      // Unreadable: refused, by the exit code Claude Code always honours.
      process.stderr.write('side talk guard: unreadable tool call, refused') // i18n-ignore
      process.exit(2)
    }
  })
}
