// Invoked with node -e, inside the disposable machine. The JSON arrives on stdin.
const fs = require('node:fs')
const home = require('node:os').homedir()
if (!fs.existsSync('/.dockerenv') || home !== '/home/ubuntu') process.exit(1)
process.umask(0o077)
const { claude, codex } = JSON.parse(fs.readFileSync(0))
for (const dir of ['.claude', '.codex']) fs.mkdirSync(home + '/' + dir, { recursive: true })
fs.writeFileSync(home + '/.claude/.credentials.json', JSON.stringify(claude), { flag: 'wx' })
fs.writeFileSync(home + '/.codex/auth.json', JSON.stringify(codex), { flag: 'wx' })
const config = home + '/.claude.json'
const existing = fs.existsSync(config) ? JSON.parse(fs.readFileSync(config)) : {}
fs.writeFileSync(config, JSON.stringify({ ...existing, hasCompletedOnboarding: true }))
