#!/usr/bin/env bash
# Keeps get on main, every 2 minutes (the weevils-get-bundle timer): moves the live checkout this service runs from
# (~/.local/share/weevils-get/live) to origin/main, restarts the service when its own code changed, and rebuilds the
# bundle the installs download. A restart cuts nothing: the service finishes its requests and hands its setups in
# progress to the next run through RAM (get/server.mjs), and Caddy holds visitors' requests meanwhile
# (lb_try_duration). Usage: get/follow-main.sh (from the live checkout).
#
# get/follow-main.sh next (the weevils-get-next timer): the same checks on origin/next, where every session's work
# lands (docs/release-workflow.md), and only if they pass: next.txt (« weevils-release next <sha> », signed) and next's
# own snapshot, in GET_NEXT_DIR (default <data>/next), served under /next.txt and /next/… for edge installs (the
# author's). main and what new installs get are never touched; neither is the service. WEEVILS_GET_FOLLOW_SELF=1 also
# moves this checkout to the commit it published, so a checkout kept for this timer runs next's own scripts.
set -euo pipefail
branch=${1:-main}
case $branch in main | next) ;; *) echo "usage: get/follow-main.sh [next]" >&2; exit 2 ;; esac
here=$(cd "$(dirname "$0")" && pwd)
live=$(git -C "$here/.." rev-parse --show-toplevel)
data=${GET_DATA:-$HOME/.local/share/weevils-get}
git -C "$live" fetch -q origin "$branch"
new=$(git -C "$live" rev-parse --verify "origin/$branch^{commit}")
if [ "$branch" = next ]; then
  pub=${GET_NEXT_DIR:-$data/next}
  old=$(cat "$pub/weevils.bundle.rev" 2>/dev/null || echo none)
else
  old=$(git -C "$live" rev-parse HEAD)
fi
# Only a commit that passes the checks goes out (installs update themselves from it). They run here, once per commit,
# in a throwaway worktree: lint, the tests (each retried twice) and the build. Red stays on the last good commit and
# keeps its log in ~/.local/share/weevils-get/ci/. WEEVILS_GET_REQUIRE_CI=0 turns the gate off.
if [ "$new" != "$old" ] && [ "${WEEVILS_GET_REQUIRE_CI:-1}" != 0 ]; then
  verdicts=$data/ci
  mkdir -p "$verdicts"
  v=$(cat "$verdicts/$new" 2>/dev/null || true)
  if [ -z "$v" ]; then
    wt=$(mktemp -d "${XDG_CACHE_HOME:-$HOME/.cache}/weevils-ci.XXXXXX")
    git -C "$live" worktree add -q --detach "$wt" "$new"
    # In this machine's heavy-job queue (server/heavy), like the sessions' own tests: never all at once with them.
    # It lowers their priority itself (niceness 10, as before): no second nice inside, which made it 19 and the
    # tests slow enough to time out behind the agents.
    heavy=$HOME/.local/bin/weevils-heavy; q="nice -n 10"; [ -x "$heavy" ] && q="$heavy --here --"
    # A time limit on the checks (WEEVILS_GET_CI_LIMIT seconds, 3 h by default, its wait in the heavy queue included):
    # a test run that never exits (2026-12-08: vitest done, a handle left open) held every next commit back for four
    # days. Past it: red for that commit, killed with all it started, and the next commit gets its own try.
    lim=${WEEVILS_GET_CI_LIMIT:-10800}; t=''; command -v timeout >/dev/null && t="timeout -k 60 $lim"
    # shellcheck disable=SC2086
    if (cd "$wt" && $t $q sh -c 'npm ci --no-audit --no-fund && npm run lint && npx vitest run --retry 2 && npm run build') >"$verdicts/$new.log" 2>&1; then v=green; else v=red; fi
    git -C "$live" worktree remove --force "$wt" || rm -rf "$wt"
    echo "$v" >"$verdicts/$new"
    ls -1t "$verdicts" | tail -n +41 | sed "s|^|$verdicts/|" | xargs -r rm -f
  fi
  if [ "$v" != green ]; then echo "$branch ${new:0:7}: checks failed (see $verdicts/$new.log), staying on ${old:0:7}" >&2; new=$old; fi
fi
if [ "$branch" = next ]; then
  [ "$new" != none ] || exit 0
  [ "$new" != "$old" ] || [ ! -s "$pub/next.txt" ] || [ ! -s "$pub/weevils.bundle" ] || exit 0
  mkdir -p "$pub"
  # The key lives with a dedicated user when get/setup-signer.sh ran: sign through it (as refresh-bundle.sh does).
  [ -n "${WEEVILS_RELEASE_SIGNER:-}" ] || [ ! -x /usr/local/lib/weevils-sign ] || export WEEVILS_RELEASE_SIGNER="$here/signer-client.sh"
  # The snapshot first (signed), then the manifest that names it: an edge install never reads a commit with no
  # snapshot of its own to take.
  "$here/make-bundle.sh" "$new" "$pub/weevils.bundle" "$live"
  echo "$new" >"$pub/weevils.bundle.rev"
  printf '{"rev":"%s","short":"%s"}\n' "$new" "${new:0:7}" >"$pub/version"
  "$here/sign-main.sh" "$new" "$pub/next.txt" next
  echo "next published on ${new:0:7}"
  [ "${WEEVILS_GET_FOLLOW_SELF:-0}" != 1 ] || git -C "$live" checkout -q --detach --force "$new"
  exit 0
fi
restart=0
if [ "$new" != "$old" ]; then
  changed=$(git -C "$live" diff --name-only "$old" "$new")
  git -C "$live" checkout -q --detach --force "$new"
  # What the service reads once, at start: its code, the install script it serves, the installer's step titles.
  if grep -qxE 'get/server\.mjs|get/landing-flow\.mjs|get/bootstrap\.sh|get/release-key\.pub|install\.sh' <<<"$changed"; then restart=1
  else echo "get on ${new:0:7} (pages and assets only: no restart)"; fi
fi
# The bundle first (signed), then the service that serves the script checking it.
WEEVILS_GET_REV=$(git -C "$live" rev-parse HEAD) "$live/get/refresh-bundle.sh"
if [ "$restart" = 1 ]; then
  systemctl --user restart weevils-get
  echo "get restarted on ${new:0:7}"
fi
