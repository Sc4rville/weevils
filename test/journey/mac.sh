#!/usr/bin/env bash
# Manual, environment-protected GitHub job only. Never run with the privacy
# recording or artifact uploads from the regular Mac smoke test.
set -euo pipefail
[[ $(uname -s) == Darwin && ${RUNNER_ENVIRONMENT:-} == github-hosted &&
   ${GITHUB_EVENT_NAME:-} == workflow_dispatch && ${GITHUB_REF:-} == refs/heads/next ]]
umask 077
export PATH="$HOME/.local/bin:$HOME/.local/share/weevils/node/bin:$PATH"
case "$1" in
  install)
    [[ ! -e $HOME/weevils && ! -e $HOME/.codex/auth.json ]]
    env -i HOME="$HOME" USER="$USER" LOGNAME="$USER" PATH=/usr/bin:/bin:/usr/sbin:/sbin \
      TMPDIR="$TMPDIR" SHELL=/bin/zsh LANG=en_US.UTF-8 /bin/bash -o pipefail -c \
      'curl -fsSL https://tryweevils.com | sh -s -- --no-link --no-auto-update' >"$HOME/.journey-install" 2>&1
    grep -qx 'status=ok' "$HOME/weevils-install.log"
    command -v codex >/dev/null || npm i --prefix "$HOME/.local" -g --no-audit --no-fund @openai/codex >/dev/null
    ;;
  seed)
    # The only step with the environment secret. Pass Keychain data through
    # stdin, never an argument. Suppress every diagnostic in this step.
    node --input-type=module >/dev/null 2>&1 <<'JS'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { subscriptions } from './test/journey/accounts.mjs'
const json = JSON.parse(process.env.JOURNEY_ACCESS)
delete process.env.JOURNEY_ACCESS
const { claude, codex } = subscriptions(path => path.startsWith('.codex/') ? json.codex : json.claude)
const encoded = Buffer.from(JSON.stringify(claude)).toString('hex')
execFileSync('/usr/bin/security', ['-i'], {
  input: 'add-generic-password -s "Claude Code-credentials" -a "' + process.env.USER + '" -X ' + encoded + '\n',
  stdio: ['pipe', 'ignore', 'ignore']
})
const home = process.env.HOME
fs.mkdirSync(home + '/.codex', {recursive:true})
fs.writeFileSync(home + '/.codex/auth.json', JSON.stringify(codex), {flag:'wx'})
const config = home + '/.claude.json'
const existing = fs.existsSync(config) ? JSON.parse(fs.readFileSync(config)) : {}
fs.writeFileSync(config, JSON.stringify({...existing, hasCompletedOnboarding:true}))
JS
    ;;
  phone) node test/journey/phone.mjs ;;
  *) exit 2 ;;
esac
