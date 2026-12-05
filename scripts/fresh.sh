#!/usr/bin/env bash
# fresh.sh — weevils as a newcomer sees it: a blank install in its own Docker container, next to your real one and
# never touching it (its own disk, network and loopback; no key, no repo, no mail, no data of yours).
#
#   scripts/fresh.sh up [--port 4177] [--url https://fresh.example.com] [--host srv-482917]
#                             builds the image from the HEAD commit if needed, starts the container, prints the link
#   scripts/fresh.sh reset    back to a just-installed state (same image, same login link): the app forgets the old
#                             one on every device as soon as it reloads
#   scripts/fresh.sh build    rebuilds the image from the HEAD commit (commit first), then reset
#   scripts/fresh.sh link     the login link (with the access code)
#   scripts/fresh.sh status | logs | down
#
#   up --lab <worktree> <lab dir>: the onboarding lab (scripts/lab.sh): weevils runs from that worktree (mounted, so a
#   change there is live after a restart) and takes remarks into the lab dir (WEEVILS_LAB_DIR). --no-lab: off.
#   FRESH_NAME=<name> runs a second blank instance next to the first (its own container, image and settings).
#   up --with-claude: Claude Code already signed in, as most newcomers have it — only the current access token of this
#   machine's login is copied in (never the refresh token: refreshing a copy would sign the original out); it expires
#   within hours, then the instance is back to "not signed in".
#   up --with-codex: Codex installed and signed in to ChatGPT as well (the friend's Mac of 2026-12-05: both already
#   there) — the same way, only the access and id tokens of this machine's Codex login, never its refresh token.
#   --without-codex: none.
#   up --guest-claude: the same copy, lent to weevboss only (WEEVILS_GUEST_CLAUDE_DIR): before the newcomer signs in
#   their own Claude, their questions get real answers instead of the sign-in link again. --no-guest-claude: none.
#
# Settings (port, public url, host name, access code) are kept in ~/.config/weevils-fresh/. The container listens on
# 127.0.0.1:<port> only: put a reverse proxy in front for HTTPS (Caddy: reverse_proxy 127.0.0.1:<port>).
set -euo pipefail
root=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
name=${FRESH_NAME:-weevils-fresh}
conf_dir=${XDG_CONFIG_HOME:-$HOME/.config}/$name
conf=$conf_dir/env
image=$name

mkdir -p "$conf_dir"
[ -f "$conf" ] || printf 'FRESH_PORT=4177\nFRESH_URL=\nFRESH_HOST=srv-482917\nFRESH_CLAUDE=\nFRESH_CODEX=\nFRESH_GUEST=\nFRESH_LAB=\nFRESH_LAB_DIR=\n' >"$conf"
# shellcheck disable=SC1090
. "$conf"
[ -s "$conf_dir/secret" ] || (umask 077 && head -c 9 /dev/urandom | base64 | tr '+/' '-_' | tr -d '=\n' >"$conf_dir/secret")
secret=$(cat "$conf_dir/secret")
FRESH_CLAUDE=${FRESH_CLAUDE:-}
FRESH_CODEX=${FRESH_CODEX:-}
FRESH_GUEST=${FRESH_GUEST:-}
FRESH_LAB=${FRESH_LAB:-}
FRESH_LAB_DIR=${FRESH_LAB_DIR:-}
save() { printf 'FRESH_PORT=%s\nFRESH_URL=%s\nFRESH_HOST=%s\nFRESH_CLAUDE=%s\nFRESH_CODEX=%s\nFRESH_GUEST=%s\nFRESH_LAB=%s\nFRESH_LAB_DIR=%s\n' "$FRESH_PORT" "$FRESH_URL" "$FRESH_HOST" "$FRESH_CLAUDE" "$FRESH_CODEX" "$FRESH_GUEST" "$FRESH_LAB" "$FRESH_LAB_DIR" >"$conf"; }

# The access token of this machine's Claude login, without its refresh token, as a credentials file on stdout.
claude_login() {
  python3 -c 'import json,os,sys
o=json.load(open(os.path.expanduser("~/.claude/.credentials.json")))["claudeAiOauth"]
json.dump({"claudeAiOauth":{k:o[k] for k in ("accessToken","expiresAt","scopes","subscriptionType") if k in o}},sys.stdout)'
}
# The same for Codex: its ChatGPT login without the refresh token (a refreshed copy would sign the original out).
codex_login() {
  python3 -c 'import json,os,sys
o=json.load(open(os.path.expanduser("~/.codex/auth.json")))
t={k:v for k,v in (o.get("tokens") or {}).items() if k!="refresh_token"}
json.dump({"auth_mode":o.get("auth_mode"),"OPENAI_API_KEY":o.get("OPENAI_API_KEY"),"tokens":t,"last_refresh":o.get("last_refresh")},sys.stdout)'
}
run_heavy() { if command -v heavy >/dev/null; then heavy "$@"; else "$@"; fi; }

build() {
  local work; work=$(mktemp -d)
  trap 'rm -rf "$work"; trap - RETURN' RETURN
  # A clone of the committed HEAD, like a user's "git clone": no uncommitted file, no node_modules, no dist.
  git clone -q "$root" "$work/weevils"
  git -C "$work/weevils" remote set-url origin "$(git -C "$root" remote get-url origin 2>/dev/null || echo "$root")"
  cp "$root/scripts/fresh/Dockerfile" "$work/Dockerfile"
  echo "image from $(git -C "$work/weevils" log -1 --format='%h %s' | cut -c1-80)"
  run_heavy docker build -q -t "$image" "$work" >/dev/null
}

start() {
  docker image inspect "$image" >/dev/null 2>&1 || build
  docker rm -f "$name" >/dev/null 2>&1 || true
  local lab=()
  [ -z "$FRESH_LAB" ] || lab=(-v "$FRESH_LAB:/home/me/weevils" -v "$FRESH_LAB_DIR:/home/me/lab" -e WEEVILS_LAB_DIR=/home/me/lab)
  docker run -d --name "$name" --hostname "$FRESH_HOST" --init --restart unless-stopped \
    --cpus 2 --memory 2g --pids-limit 1024 --security-opt no-new-privileges \
    -p "127.0.0.1:$FRESH_PORT:4179" -e FRESH_URL="$FRESH_URL" -e FRESH_SECRET="$secret" \
    -e WEEVILS_GUEST_CLAUDE_DIR=/home/me/.config/weevils/guest-claude "${lab[@]}" "$image" >/dev/null
  if [ "$FRESH_CLAUDE" = 1 ]; then
    claude_login | docker exec -i "$name" sh -c 'umask 077 && mkdir -p ~/.claude && cat > ~/.claude/.credentials.json'
    docker exec "$name" sh -c 'f=~/.claude.json; [ -s "$f" ] || echo "{}" > "$f"; python3 -c "import json,sys; p=sys.argv[1]; d=json.load(open(p)); d[\"hasCompletedOnboarding\"]=True; json.dump(d,open(p,\"w\"))" "$f"'
  fi
  if [ "$FRESH_CODEX" = 1 ]; then
    docker exec -u root "$name" sh -c 'command -v codex >/dev/null || npm i -g --no-audit --no-fund @openai/codex >/dev/null 2>&1'
    codex_login | docker exec -i "$name" sh -c 'umask 077 && mkdir -p ~/.codex && cat > ~/.codex/auth.json'
  fi
  if [ "$FRESH_GUEST" = 1 ]; then
    claude_login | docker exec -i "$name" sh -c 'umask 077 && mkdir -p ~/.config/weevils/guest-claude && cat > ~/.config/weevils/guest-claude/.credentials.json'
  fi
  for _ in $(seq 1 40); do curl -fs "http://127.0.0.1:$FRESH_PORT/api/me" >/dev/null 2>&1 && break; sleep 0.5; done
  curl -fs "http://127.0.0.1:$FRESH_PORT/api/me" >/dev/null || { echo "weevilsd did not answer, see: $0 logs" >&2; exit 1; }
}

link() {
  local base=${FRESH_URL:-http://127.0.0.1:$FRESH_PORT}
  echo "$base/#k=$secret"
}

cmd=${1:-status}
shift || true
case "$cmd" in
  up)
    while [ $# -gt 0 ]; do
      case "$1" in
        --port) FRESH_PORT=$2; shift ;;
        --url) FRESH_URL=${2%/}; shift ;;
        --host) FRESH_HOST=$2; shift ;;
        --with-claude) FRESH_CLAUDE=1 ;;
        --without-claude) FRESH_CLAUDE='' ;;
        --with-codex) FRESH_CODEX=1 ;;
        --without-codex) FRESH_CODEX='' ;;
        --guest-claude) FRESH_GUEST=1 ;;
        --no-guest-claude) FRESH_GUEST='' ;;
        --lab) FRESH_LAB=$2; FRESH_LAB_DIR=$3; shift 2 ;;
        --no-lab) FRESH_LAB=''; FRESH_LAB_DIR='' ;;
        *) echo "unknown option: $1" >&2; exit 1 ;;
      esac
      shift
    done
    save
    start
    link ;;
  reset) start; echo "blank again"; link ;;
  build) build; start; link ;;
  link) link ;;
  status) docker ps -a --filter "name=^$name$" --format '{{.Names}}: {{.Status}} ({{.Ports}})' ;;
  logs) exec docker logs -f --tail 100 "$name" ;;
  down) docker rm -f "$name" >/dev/null 2>&1 && echo "stopped" || echo "not running" ;;
  *) sed -n 2,24p "$0" | sed 's/^# \{0,1\}//'; exit 1 ;;
esac
