#!/usr/bin/env bash
# Claude's first sign-in on a blank machine, end to end: a real weevils (scripts/fresh.sh: Ubuntu, Claude Code
# installed, never signed in, the real installer), the real Claude Code, Claude's real servers. Each case starts from
# a just-installed container and reads weevboss's thread as the app shows it. The rule checked: weevboss never says
# « Claude is connected » until a first real turn has answered (2026-12-02, a father's Mac: it said so after a sign-in
# that had failed).
#
#   FRESH_NAME=<name> test/docker/claude-signin.sh [case…]     cases: abandoned failed slow succeeded refused restart
#
# The container is FRESH_NAME's (scripts/fresh.sh up / build first). « succeeded » copies this machine's Claude access
# token in (never its refresh token, as scripts/fresh.sh --with-claude does): skipped without a login here. What it
# cannot do: a real person's sign-in on claude.ai, an account without a subscription (« refused » holds a token
# Claude refuses instead), a Mac (the Keychain is its trace there; here the credentials file, the same trace for weevils).
set -uo pipefail
root=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
name=${FRESH_NAME:?FRESH_NAME: the fresh container to use}
CONNECTED='is connected|is signed in|already connected|est connecté|déjà connecté'
pass=0 failed=0
ok() { pass=$((pass + 1)); echo "  PASS $*"; }
ko() { failed=$((failed + 1)); echo "  FAIL $*"; }
in_c() { docker exec -u me "$name" bash -c "$1"; }
api() { # METHOD PATH [JSON]
  local body=${3:-'{}'} data=()
  [ "$1" = GET ] || data=(--data-binary "$body")
  docker exec -u me "$name" curl -s -m 150 -X "$1" -H 'content-type: application/json' -H @/home/me/.local/share/weevils/local-token "${data[@]}" "http://127.0.0.1:4179$2"
}
said() { api GET /api/snapshot | jq -r '.main[]? | .text' 2>/dev/null; }
connected() { said | grep -Eiq "$CONNECTED"; }
last_link() { said | grep -Eo 'https://claude\.(ai|com)/oauth/authorize[^) ]*' | tail -1; }
logs() { docker logs "$name" 2>&1; }
up() {
  for _ in $(seq 1 120); do api GET /api/me >/dev/null 2>&1 && [ -n "$(api GET /api/me)" ] && return 0; sleep 1; done
  echo "weevilsd did not answer in $name" >&2; exit 1
}
fresh() { FRESH_NAME=$name "$root/scripts/fresh.sh" reset >/dev/null && up; }
hello() { api POST /api/setup/welcome '{"device":{"os":"mac","mobile":false,"standalone":false}}' >/dev/null; }
creds() { printf '%s' "$1" | docker exec -i -u me "$name" sh -c 'umask 077 && mkdir -p ~/.claude && cat > ~/.claude/.credentials.json'; }
# The traces of an old login that Claude Code itself calls signed out (an expired session, no refresh possible).
STALE='{"claudeAiOauth":{"accessToken":"sk-ant-oat01-old","refreshToken":"sk-ant-ort01-old","expiresAt":1,"scopes":["user:inference"]}}'
# A login Claude Code holds and calls signed in, that Claude's servers refuse.
DEAD='{"claudeAiOauth":{"accessToken":"sk-ant-oat01-dead","refreshToken":"sk-ant-ort01-dead","expiresAt":4102444800000,"scopes":["user:inference","user:profile"],"subscriptionType":"pro"}}'
# Watched for a while: weevils looks every 5 s, Claude Code's answer is kept 30 s.
never_connected() { # SECONDS LABEL
  local end=$((SECONDS + $1))
  while [ $SECONDS -lt $end ]; do connected && { ko "$2: weevboss said connected"; said | grep -Ei "$CONNECTED" | head -2 | sed 's/^/       /'; return 1; }; sleep 5; done
  ok "$2: never « connected » in $1 s"
}

case_abandoned() {
  echo "- link tapped, sign-in never finished"
  fresh; hello
  local link; link=$(last_link)
  [ -n "$link" ] && ok "the hello carries Claude's sign-in link" || ko "no sign-in link in the hello"
  curl -s -o /dev/null -m 20 "$link" || true
  never_connected 75 "abandoned"
  api POST /api/main '{"text":"it does not work"}' >/dev/null
  sleep 8
  said | tail -1 | grep -q 'oauth/authorize' && ok "a message brings the sign-in link back" || ko "no link after the message: $(said | tail -1 | cut -c1-120)"
}

case_failed() {
  echo "- a code Claude refuses"
  fresh; hello
  api POST /api/setup/apply '{"brick":"claude","values":{"code":"thisisnotarealcode0123456789#notarealstate"}}' >/dev/null
  local t; t=$(said)
  echo "$t" | grep -q 'accept this code' && ok "said plainly: Claude does not accept the code" || ko "no plain refusal: $(echo "$t" | tail -1 | cut -c1-140)"
  echo "$t" | tail -1 | grep -q 'oauth/authorize' && ok "a new link follows" || ko "no new link"
  never_connected 45 "failed"
}

case_slow() {
  echo "- an old login's trace, then Claude Code too slow to answer (the 2026-12-02 Mac)"
  fresh; creds "$STALE"; hello
  [ -n "$(last_link)" ] && ok "Claude Code says signed out: the hello carries the link" || ko "no link in the hello"
  # The trace stays (on a Mac the Keychain entry does), and `claude auth status` now takes 40 s.
  creds "$STALE"
  in_c 'real=$(readlink -f "$(command -v claude)"); mkdir -p ~/.local/bin; printf "#!/bin/sh\nif [ \"\$1\" = auth ] && [ \"\$2\" = status ]; then sleep 40; fi\nexec %s \"\$@\"\n" "$real" > ~/.local/bin/claude; chmod +x ~/.local/bin/claude'
  never_connected 90 "slow"
  in_c 'rm -f ~/.local/bin/claude'
}

case_succeeded() {
  echo "- signed in (a real Claude login copied in after the hello, as a sign-in in a terminal would)"
  [ -s "$HOME/.claude/.credentials.json" ] || { echo "  SKIP no Claude login on this machine"; return; }
  fresh; hello
  python3 -c 'import json,os,sys
o=json.load(open(os.path.expanduser("~/.claude/.credentials.json")))["claudeAiOauth"]
json.dump({"claudeAiOauth":{k:o[k] for k in ("accessToken","expiresAt","scopes","subscriptionType") if k in o}},sys.stdout)' | docker exec -i -u me "$name" sh -c 'umask 077 && mkdir -p ~/.claude && cat > ~/.claude/.credentials.json'
  local end=$((SECONDS + 120))
  while [ $SECONDS -lt $end ] && ! connected; do sleep 5; done
  local n; n=$(said | grep -Eic "$CONNECTED")
  [ "$n" = 1 ] && ok "« connected » said once" || ko "« connected » said $n times"
  logs | grep -q 'first turn answered' && ok "after a real first turn answered" || ko "no first turn in the log"
}

case_refused() {
  echo "- Claude Code holds a login Claude refuses (as an account without a subscription would be)"
  fresh; hello; creds "$DEAD"
  local end=$((SECONDS + 90))
  while [ $SECONDS -lt $end ] && ! said | grep -q 'go through'; do connected && break; sleep 5; done
  local t; t=$(said)
  echo "$t" | grep -Eiq "$CONNECTED" && ko "refused: weevboss said connected" || ok "refused: never « connected »"
  echo "$t" | grep -q 'go through' && ok "said plainly that the sign-in did not go through" || ko "no plain line"
  echo "$t" | tail -1 | grep -q 'oauth/authorize' && ok "a new link follows" || ko "no new link"
}

case_restart() {
  echo "- the same refused login after weevilsd restarts"
  docker restart "$name" >/dev/null && up
  creds "$DEAD"
  never_connected 60 "restart"
}

cases=${*:-abandoned failed slow refused restart succeeded}
echo "container $name: $(docker exec -u me "$name" sh -c 'cd ~/weevils && git log -1 --format="%h %s"' | cut -c1-80)"
for c in $cases; do "case_$c"; done
echo "$pass passed, $failed failed"
[ "$failed" = 0 ]
