#!/usr/bin/env bash
# The onboarding on a blank machine, end to end (docs/onboarding.md): a real weevils (scripts/fresh.sh: Ubuntu, Claude
# Code installed, the real installer), real browsers (a computer and an iPhone-sized phone, test/docker/onboarding.mjs)
# and, for the cases with Claude, Claude's real servers. Each case starts from a just-installed container.
#
#   FRESH_NAME=<name> FRESH_PORT=<port> test/docker/onboarding.sh [case…] [--shots <dir>]
#     signed-out    Claude not signed in, 3 conversations, a local address: skip Claude, the phone's code, the phone
#                   signs in, pick one conversation, skip GitHub, the end; then nothing more comes
#     proven        Claude Code signed in (this machine's access token, never its refresh token), an https address,
#                   no conversation: « already connected » after a real first turn, the phone and its notifications,
#                   the end
#     phone-first   the same, opened on an iPhone first, 3 conversations: notifications as step 2; a real request
#                   typed there ends the onboarding
#
# Needs Docker, playwright-core with a Chromium (weevils capture installs them) and, for proven and phone-first, a
# Claude login on this machine. The test copy lets its own browsers speak as the user (WEEVILS_ALLOW_LOCAL_VOICE=1,
# as scripts/test-copy.sh): headless browsers are refused that on a real install.
set -uo pipefail
root=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
name=${FRESH_NAME:?FRESH_NAME: the fresh container to use}
port=${FRESH_PORT:-4251}
shots=${TMPDIR:-/tmp}/$name-shots
cases=()
while [ $# -gt 0 ]; do
  case "$1" in
    --shots) shots=$2; shift ;;
    *) cases+=("$1") ;;
  esac
  shift
done
[ ${#cases[@]} -gt 0 ] || cases=(signed-out proven phone-first)
fresh() { FRESH_NAME=$name "$root/scripts/fresh.sh" "$@" >/dev/null; }
in_c() { docker exec -u me "$name" bash -c "$1"; }
up() {
  for _ in $(seq 1 120); do curl -fs "http://127.0.0.1:$port/api/me" >/dev/null 2>&1 && return 0; sleep 1; done
  echo "weevilsd did not answer in $name" >&2; exit 1
}
# Three Claude Code conversations: two of this autumn, one from last year (« since <month> » brings two).
seed() {
  in_c 'set -e; d=~/.claude/projects/-home-me-projects-shop; mkdir -p "$d"
    put() { # id date title
      printf "{\"type\":\"user\",\"sessionId\":\"%s\",\"cwd\":\"/home/me/projects/shop\",\"entrypoint\":\"cli\",\"userType\":\"external\",\"timestamp\":\"%sT10:00:00Z\",\"message\":{\"role\":\"user\",\"content\":\"%s\"}}\n" "$1" "$2" "$3" >"$d/$1.jsonl"
      printf "{\"type\":\"assistant\",\"sessionId\":\"%s\",\"cwd\":\"/home/me/projects/shop\",\"timestamp\":\"%sT10:01:00Z\",\"message\":{\"role\":\"assistant\",\"content\":[{\"type\":\"text\",\"text\":\"Done.\"}]}}\n" "$1" "$2" >>"$d/$1.jsonl"
      touch -d "$2 10:01" "$d/$1.jsonl"
    }
    put 0b6f2a1e-6a3c-4f0e-9d51-2f1c8a7e4b01 2026-11-28 "Fix the shop checkout"
    put 1c7e3b2f-7b4d-4e1f-8e62-3a2d9b8f5c02 2026-11-20 "Invoices export"
    put 2d8f4c3a-8c5e-4d2a-9f73-4b3eac905d03 2025-04-02 "Old blog theme"'
}
start() { # fresh.sh options…
  fresh up --port "$port" --no-guest-claude "$@"
  in_c '~/.local/bin/weevils-service config set WEEVILS_ALLOW_LOCAL_VOICE 1 >/dev/null'
}
restart() { docker restart "$name" >/dev/null && up; }

status=0
for c in "${cases[@]}"; do
  echo "- $c"
  case "$c" in
    signed-out) start --without-claude --url '' && seed && restart ;;
    proven) start --with-claude --url https://onboarding.example.invalid && restart ;;
    phone-first) start --with-claude --url https://onboarding.example.invalid && seed && restart ;;
    *) echo "unknown case: $c" >&2; status=1; continue ;;
  esac
  # The login link's code goes to the browsers on stdin, never on a command line.
  FRESH_NAME=$name "$root/scripts/fresh.sh" link | sed -n 's/^.*#k=//p' |
    node "$root/test/docker/onboarding.mjs" "$c" "http://127.0.0.1:$port" "$shots" || status=1
done
echo "screenshots: $shots"
exit $status
