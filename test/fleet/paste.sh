#!/bin/bash
# Only inside a throwaway runner. The fixture's node is outside the installer's PATH.
set -euo pipefail
[ "${GITHUB_ACTIONS:-}" = true ] || [ -e /.dockerenv ] || exit 2
root=$1
export WEEVILS_REPO=$PWD WEEVILS_INSTALL_SH=$PWD/install.sh
export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0="url.file://$root/projects/example.insteadOf" GIT_CONFIG_VALUE_0=https://github.com/example/shop.git
HOME="$root" "$2" test/fleet/join.mjs serve "$root" &
fixture=$!
trap 'kill "$fixture" 2>/dev/null || true' EXIT
for i in {1..30}; do [ ! -s "$root/line" ] || break; sleep 1; done
read -r port code relay <"$root/line"
! grep -q '^WEEVILS_LEAD=' "$root/.config/weevils/env" || exit 1
curl -fsSL "http://127.0.0.1:$port/api/join.sh" | /bin/bash -s "$code"
export PATH="$HOME/.local/bin:$HOME/.local/share/weevils/node/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
for bin in node git tmux gh claude codex; do command -v "$bin" >/dev/null; done
[ -s "$HOME/weevils/dist/index.html" ] && [ -s "$HOME/weevils/next/dist/index.html" ] || exit 1
grep -qx 'project ready' "$HOME/projects/example/README.md"
p=$("$HOME/.local/bin/weevils-service" config get WEEVILS_PORT)
for i in {1..30}; do
  if curl -sf -H @"$HOME/.local/share/weevils/local-token" "http://127.0.0.1:$p/api/lead/status" | jq -e '.role=="follower" and .leader=="first"' >/dev/null; then
    echo 'PASS one line, tools, both apps, project and follower'
    grep -qx 'WEEVILS_LEAD=1' "$root/.config/weevils/env"
    git --git-dir="$root/vault.git" rev-parse --verify refs/core/state >/dev/null
    phone() { curl -sf -m 5 -H 'Host: mobile.example.test' "http://127.0.0.1:$relay/api/lead/door" | jq -e '.leading' >/dev/null; }
    phone
    kill -USR2 "$fixture"
    for j in {1..120}; do
      if phone && curl -sf -H @"$HOME/.local/share/weevils/local-token" "http://127.0.0.1:$p/api/lead/status" | jq -e '.role=="leader" and .term>=2' >/dev/null; then
        grep -qx violet "$HOME/.local/share/weevils/boss/proof"
        echo 'PASS automatic activation, encrypted recovery and same phone relay after leader loss'
        "$HOME/.local/bin/weevils-service" stop
        exit 0
      fi
      sleep 1
    done
    exit 1
  fi
  sleep 1
done
exit 1
