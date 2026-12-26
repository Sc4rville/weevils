#!/usr/bin/env bash
# A separate, protected manual job. No process recording, logs or plaintext artifacts.
set -euo pipefail
[[ $(uname -s) == Darwin && ${RUNNER_ENVIRONMENT:-} == github-hosted &&
   ${GITHUB_EVENT_NAME:-} == workflow_dispatch && ${GITHUB_REF:-} == refs/heads/next ]]
umask 077
export PATH="$HOME/.local/bin:$HOME/.local/share/weevils/node/bin:$PATH"
case "$1" in
  install)
    [[ ! -e $HOME/weevils && ! -e $HOME/.codex/auth.json ]]
    mkdir "$HOME/journey"
    cp test/journey/{accounts,phone}.mjs test/journey/browser/*.{mjs,sh,json} "$HOME/journey/"
    case "$2" in
      release|next) url=https://tryweevils.com ;;
      *) exit 2 ;;
    esac
    line() {
      if [[ $2 == next ]]; then curl -fsSL "$1" | sed 's@/weevils\.bundle@/next/weevils.bundle@g'
      else curl -fsSL "$1"; fi
    }
    line "$url" "$2" | env -i HOME="$HOME" USER="$USER" LOGNAME="$USER" PATH=/usr/bin:/bin:/usr/sbin:/sbin \
      TMPDIR="$TMPDIR" SHELL=/bin/zsh LANG=en_US.UTF-8 sh -s -- --no-link --no-auto-update >"$HOME/.journey-install" 2>&1
    grep -qx 'status=ok' "$HOME/weevils-install.log"
    branch=main
    [[ $2 != next ]] || branch=next
    head=$(git ls-remote https://github.com/Sc4rville/weevils.git "refs/heads/$branch" | cut -f1)
    [[ $head =~ ^[a-f0-9]{40}$ && $(git -C "$HOME/weevils" log -1 --format=%s) == "weevils ${head:0:7}" ]]
    bash "$HOME/journey/install.sh" >"$HOME/.journey-tools" 2>&1
    (cd "$HOME/journey" && node site.mjs "$2") >/dev/null 2>&1 || true
    ;;
  seed)
    cd "$HOME/journey"
    node --input-type=module >/dev/null 2>&1 <<'JS'
import fs from 'node:fs'
import { subscriptions } from './accounts.mjs'
const home = process.env.HOME
const { token, codex } = subscriptions(() => JSON.parse(process.env.JOURNEY_CODEX_AUTH), process.env.CLAUDE_CODE_OAUTH_TOKEN)
if (!token) process.exit(1)
fs.appendFileSync(home + '/.config/weevils/env', '\nCLAUDE_CODE_OAUTH_TOKEN=' + token + '\n')
fs.mkdirSync(home + '/.codex', {recursive:true})
fs.writeFileSync(home + '/.codex/auth.json', JSON.stringify(codex), {flag:'wx'})
const config = home + '/.claude.json'
const existing = fs.existsSync(config) ? JSON.parse(fs.readFileSync(config)) : {}
fs.writeFileSync(config, JSON.stringify({...existing, hasCompletedOnboarding:true}))
JS
    ;;
  browser)
    cd "$HOME/journey"
    bash enable.sh
    rc=0
    mkdir -p evidence
    node phone.mjs >checkpoints 2>/dev/null || rc=1
    node impressions.mjs >/dev/null 2>&1 || true
    if grep -q '^4 Codex finished' checkpoints; then node testers.mjs >/dev/null 2>&1 || rc=1; fi
    if [[ -f evidence/checks.json ]]; then node critics.mjs >/dev/null 2>&1 || true; fi
    if [[ -f evidence/checks.json ]]; then
      node probes.mjs >/dev/null 2>&1 || true
      node judge.mjs >/dev/null 2>&1 || true
      if grep -q '^2 codex connected' checkpoints; then node working.mjs >/dev/null 2>&1 || true; fi
    fi
    node --input-type=module - "$rc" <<'JS'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
const revision = execFileSync('git',['-C',process.env.HOME+'/weevils','log','-1','--format=%s'],{encoding:'utf8'}).trim().split(' ')[1]
const marks = fs.readFileSync('checkpoints','utf8').trim().split('\n').filter(line => /^(FAIL )?[1-4] [A-Za-z0-9 ,_-]{1,110}$/.test(line))
fs.writeFileSync('evidence/mac.json',JSON.stringify({revision,marks,code:Number(process.argv[2])}))
JS
    node pack.mjs | age -r "$JOURNEY_RECIPIENT" -o "$RUNNER_TEMP/screens.age"
    exit "$rc" ;;
  *) exit 2 ;;
esac
