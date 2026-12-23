#!/bin/bash
# What happens to a weevils after its first install: updates (as installed, then modified by hand), an uninstall and
# a new install with the same public line, and the Node.js it runs on. Run on a machine where weevils was JUST
# installed by the public line (`curl -fsSL https://tryweevils.scarville.tech | sh`), as the user it belongs to: at
# the end of test/macos/fresh-install.sh on a GitHub Mac, inside a blank container by test/lifecycle/linux-public-line.sh.
# It changes that install (updates, uninstalls, installs again): never run it on a machine someone uses.
#
#   /bin/bash test/lifecycle/after-install.sh
#   WVCI_OUT=<dir>          where the results go: lifecycle.json, lifecycle.md, logs/ (default $RUNNER_TEMP/lifecycle)
#   WVLC_BASE=<url>         the setup service of the line used again for the new install (default the public one)
#   WVLC_LINE_OPTS=<opts>   its options (default --no-link: no phone address claimed on the official relay)
#   WVLC_UPDATE_MIN=15  WVLC_UNINSTALL_MIN=5  WVLC_REINSTALL_MIN=25   the bound of each step, in minutes
#   WVLC_STEPS="…"          only these steps (ids below, space-separated)
#   WEEVILS_UPDATE_URL      passed on to weevils-update as is (a test setup service's address)
#
# Steps, each PASS, FAIL or BLOCKED (no outcome within its bound: stopped, the next step runs), with its duration:
#   preflight             the service answers before anything
#   update-modified       a tracked file of the install changed by hand, then weevils-update --now: it ends in time, the
#                         service still answers, the install moves when a newer version is out and the change is still
#                         there after (or set aside, and the person told in For you). Left alone, or set aside silently:
#                         FAIL. Runs first so that a newer version, when one is out, is there to be missed.
#   update-untracked      an untracked file added: the update goes on as if nothing (moves when a newer version is out),
#                         the file is kept, the service answers
#   update-clean          nothing changed: on the newest version of the install's own source after the run, in time, the
#                         service answers on its port
#                         « Newest » is what the install's own update source hands out (its channel, its setup service,
#                         its releases: what weevils-update reads), never assumed. Nothing published there (a stable
#                         channel before its first release): PASS with a note, a move not proved. A weevils-update that
#                         ends with an error code: FAIL.
#   node-after-update     the server runs on weevils' own Node.js (~/.local/share/weevils/node/)
#   uninstall             install.sh --uninstall: service, units, commands and hooks gone, port free, the person's
#                         Claude Code conversations untouched, settings kept
#   reinstall             the same public line again: service back, the app (onboarding) answers, status=ok
#   node-after-reinstall  weevils' own Node.js again
#
# Exit code: 1 when a step failed; blocked steps alone leave it at 0 (they are in lifecycle.json all the same).
# Portable: macOS's /bin/bash 3.2 and BSD tools as well as Linux; no Node.js needed (a fresh Mac has none on its PATH).
# The access code and the login link are never written anywhere (masked, like test/macos/fresh-install.sh does).
set -uo pipefail
here=$(cd "$(dirname "$0")" && pwd)
# shellcheck source=test/lifecycle/lib.sh
. "$here/lib.sh"

out=${WVCI_OUT:-${RUNNER_TEMP:-$HOME}/lifecycle}
base=${WVLC_BASE:-https://tryweevils.scarville.tech}
line_opts=${WVLC_LINE_OPTS---no-link}
upd_s=$((${WVLC_UPDATE_MIN:-15} * 60))
un_s=$((${WVLC_UNINSTALL_MIN:-5} * 60))
re_s=$((${WVLC_REINSTALL_MIN:-25} * 60))
only=" ${WVLC_STEPS:-} "

# weevils' commands, and the system tools the line may have put in the home folder (get/bootstrap.sh: git, python3…).
PATH=$HOME/.local/bin:$PATH
[ ! -d "$HOME/.local/share/weevils/sys/bin" ] || PATH=$HOME/.local/share/weevils/sys/bin:$PATH
export PATH
conf=$HOME/.config/weevils/env
svc_conf=$HOME/.config/weevils/service.conf
data=$HOME/.local/share/weevils
cfgv() { sed -n "s/^[[:space:]]*$1[[:space:]]*=[[:space:]]*[\"']\{0,1\}\([^\"']*\).*/\1/p" "$conf" 2>/dev/null | tail -1; }
dir=$(sed -n 's/^WEEVILS_DIR=//p' "$svc_conf" 2>/dev/null | head -1 | tr -d "'\"")
dir=${dir:-$HOME/weevils}
port=$(cfgv WEEVILS_PORT)
port=${port:-4179}
LC_SECRET=$(cat "$HOME/.config/weevils/secret" 2>/dev/null || true)
export LC_SECRET
# systemd --user from a shell with no login session (docker exec, ssh -T): its bus is where the uid's runtime folder is.
if [ "$(uname -s)" = Linux ]; then
  export XDG_RUNTIME_DIR=${XDG_RUNTIME_DIR:-/run/user/$(id -u)}
  export DBUS_SESSION_BUS_ADDRESS=${DBUS_SESSION_BUS_ADDRESS:-unix:path=$XDG_RUNTIME_DIR/bus}
fi

lc_init "$out" lifecycle
echo "== weevils after its install: $LC_PLATFORM $LC_ARCH, $dir, port $port =="

want() { case $only in '  ') return 0 ;; *" $1 "*) return 0 ;; *) return 1 ;; esac; }
g() { GIT_TERMINAL_PROMPT=0 git -C "$dir" "$@"; }
# Where this install takes its updates from, read the way server/weevils-update reads it: its channel (stable: the
# numbered releases on GitHub, once the version installed carries the stable key; edge: next, as the setup service
# signs it), its setup service, its releases. Never assumed: a Mac installed from a test service is not the public main.
from_url=${WEEVILS_UPDATE_URL:-$(cfgv WEEVILS_UPDATE_URL)}
from_url=${from_url:-https://get.scarville.tech}
channel=$(cfgv WEEVILS_CHANNEL)
[ -n "$channel" ] || [ "$(cfgv WEEVILS_AUTHOR)" != 1 ] || channel=edge
[ "$channel" = edge ] || channel=stable
track=main
[ "$channel" = stable ] || track=next
src_url=$from_url
[ "$track" = main ] || src_url=$from_url/$track
rel=${WEEVILS_RELEASES_URL:-$(cfgv WEEVILS_RELEASES_URL)}
if [ -z "$rel" ]; then
  repo=$(g remote get-url origin 2>/dev/null | sed -n 's#^\(https://github.com/\|git@github.com:\)\([^/]*/[^/]*\)$#\2#p' | sed 's/\.git$//')
  rel="https://github.com/${repo:-Sc4rville/weevils}/releases/latest/download"
fi
# The snapshot the install sits on (« weevils <revision> », get/make-bundle.sh; the person's commits may be on top).
snapshot() { g log --format=%s -n 300 2>/dev/null | sed -n 's/^weevils \([0-9a-f]\{7,40\}\)$/\1/p' | head -1; }
version() { local s; s=$(snapshot); [ -n "$s" ] && printf '%s' "${s:0:7}" || g rev-parse --short HEAD 2>/dev/null; }
# The newest version that source hands out (a full revision; empty: none published, or no answer), and where it looked.
stable_src() { [ "$channel" = stable ] && [ -s "$dir/get/stable-key.pub" ]; }
source_desc() { if stable_src; then printf 'stable, %s' "$rel"; elif [ -n "$(snapshot)" ]; then printf '%s, %s' "$channel" "$src_url"; else printf '%s, %s/%s.txt' "$channel" "$from_url" "$track"; fi; }
latest() {
  if stable_src; then curl -fsSL -m 20 "$rel/stable.txt" 2>/dev/null | sed -n '1s/^weevils-release stable \([0-9a-f]\{40\}\) .*/\1/p'
  elif [ -n "$(snapshot)" ]; then curl -fsS -m 20 "$src_url/version" 2>/dev/null | sed -n 's/.*"rev":"\([0-9a-f]\{40\}\)".*/\1/p'
  else curl -fsS -m 20 "$from_url/$track.txt" 2>/dev/null | sed -n "1s/^weevils-release $track \([0-9a-f]\{40\}\)\$/\1/p"; fi
}
# What the updater recorded for the app (update.json, flat: every value a string; server/updates.ts reads it).
ustate() { sed -n "s/^  \"$1\": \"\(.*\)\",\{0,1\}\$/\1/p" "$data/update.json" 2>/dev/null | head -1; }
# The texts of the For you stream (foryou.json, any shape: every "text" of an object with an id).
foryou_texts() {
  [ -f "$data/foryou.json" ] || return 0
  python3 - "$data/foryou.json" <<'PY' 2>/dev/null || true
import json, sys
seen = []
def walk(o):
    if isinstance(o, dict):
        if isinstance(o.get("text"), str) and "id" in o:
            seen.append(str(o["id"]) + "\t" + o["text"].replace("\n", " ")[:200])
        for v in o.values(): walk(v)
    elif isinstance(o, list):
        for v in o: walk(v)
walk(json.load(open(sys.argv[1])))
print("\n".join(seen))
PY
}
# Another weevils-update (its timer) holds the lock: a run asked now would end at once, having done nothing.
wait_updater_idle() {
  local n=0
  while [ "$n" -lt 120 ]; do
    if [ -d /proc/self ]; then
      grep -qs 'weevils-update' /proc/[0-9]*/cmdline || return 0
    else
      pgrep -f 'weevils-update' >/dev/null 2>&1 || return 0
    fi
    sleep 1; n=$((n + 1))
  done
}

# run_update <label> — weevils-update --now, bounded; what it did lands in $LC_TMP/<label>.*:
#   .outcome  moved | up-to-date | left-alone | later | not-updated | error | hung   .said  its new update.log lines
#   .foryou   new For you posts   .rc  its exit code   .from/.to  the version before and after   .newer  the newest out
#   .state    what update.json says after (last outcome, problem, set-aside branch)
run_update() {
  local l=$1 lines0 before rc said
  wait_updater_idle
  lines0=0
  [ ! -f "$data/update.log" ] || lines0=$(wc -l <"$data/update.log" | tr -d ' ')
  foryou_texts >"$LC_TMP/$l.fy0"
  before=$(g rev-parse HEAD 2>/dev/null)
  version >"$LC_TMP/$l.from"
  latest >"$LC_TMP/$l.newer"
  lc_bounded $((upd_s - 60)) "$LC_TMP/$l.out" "$HOME/.local/bin/weevils-update" --now
  rc=$?
  # Its own words, in the step's log.
  echo "\$ weevils-update --now   (code $rc)"; cat "$LC_TMP/$l.out"
  echo "$rc" >"$LC_TMP/$l.rc"
  version >"$LC_TMP/$l.to"
  : >"$LC_TMP/$l.said"
  [ ! -f "$data/update.log" ] || tail -n +"$((lines0 + 1))" "$data/update.log" | sed 's/^[0-9T:Z-]* //' >"$LC_TMP/$l.said"
  # A post appears once weevilsd is back (the update restarts it): give it that moment.
  lc_wait_up "$port" 90 || true
  sleep 3
  foryou_texts >"$LC_TMP/$l.fy1"
  grep -vxF -f "$LC_TMP/$l.fy0" "$LC_TMP/$l.fy1" 2>/dev/null | cut -f2 >"$LC_TMP/$l.foryou" || true
  printf 'last=%s problem=%s blocked=%s kept=%s' "$(ustate last_outcome)" "$(ustate problem)" "$(ustate blocked)" "$(ustate kept_branch)" >"$LC_TMP/$l.state"
  said=$(tr '\n' ' ' <"$LC_TMP/$l.said")
  if [ "$rc" = 124 ]; then echo hung
  elif [ "$rc" != 0 ]; then echo error
  elif printf '%s' "$said" | grep -q 'updated to'; then echo moved
  elif printf '%s' "$said" | grep -q 'left alone'; then echo left-alone
  elif printf '%s' "$said" | grep -q 'later'; then echo later
  elif [ -n "$said" ] || [ "$(g rev-parse HEAD 2>/dev/null)" != "$before" ]; then echo not-updated
  else echo up-to-date; fi >"$LC_TMP/$l.outcome"
}
# A one-line account of a run_update, for the step's detail.
account() {
  local l=$1 newer
  newer=$(cut -c1-7 "$LC_TMP/$l.newer")
  printf '%s in %s (code %s); version %s → %s; newest out (%s): %s; update.log: «%s»; update.json: %s; For you: «%s»' \
    "$(cat "$LC_TMP/$l.outcome")" "$2" "$(cat "$LC_TMP/$l.rc")" "$(cat "$LC_TMP/$l.from")" "$(cat "$LC_TMP/$l.to")" \
    "$(source_desc)" "${newer:-none}" "$(tr '\n' ' ' <"$LC_TMP/$l.said" | cut -c1-200)" "$(cat "$LC_TMP/$l.state")" \
    "$(tr '\n' ' ' <"$LC_TMP/$l.foryou" | cut -c1-160)"
}
# A commit build can be ahead of the published release. Require independent evidence
# of the downgrade: both snapshot identities, both dates, refusal and an unchanged build.
older_release() {
  local l=$1 offered installed base candidate
  offered=$(cat "$LC_TMP/$l.newer")
  installed=$(cat "$LC_TMP/$l.from")
  [ -n "$offered" ] && [ -n "$installed" ] && [ "$(cat "$LC_TMP/$l.to")" = "$installed" ] || return 1
  grep -q ' is older than .*: not installed' "$LC_TMP/$l.said" || return 1
  [ "$(g log -1 --format=%s FETCH_HEAD 2>/dev/null)" = "weevils ${offered:0:7}" ] || return 1
  candidate=$(g log -1 --format=%ct FETCH_HEAD 2>/dev/null)
  base=$(g log -1 --format=%ct --grep="^weevils $installed\$" HEAD 2>/dev/null)
  [ -n "$candidate" ] && [ -n "$base" ] && [ "$candidate" -lt "$base" ]
}
# Was a newer version out than the one installed before the run? (Nothing published: no.)
newer_was_out() { local n f; n=$(cat "$LC_TMP/$1.newer"); f=$(cat "$LC_TMP/$1.from"); [ -n "$n" ] && [ -n "$f" ] && ! older_release "$1" && case $n in "$f"*) false ;; *) true ;; esac; }
# The verdict shared by the three update steps: what must hold whatever the case. Prints a reason when it does not.
update_broken() {
  local l=$1 o
  o=$(cat "$LC_TMP/$l.outcome")
  if [ "$o" = hung ]; then echo "the update did not end within $((upd_s - 60))s"
  elif [ "$o" = error ]; then echo "weevils-update ended with code $(cat "$LC_TMP/$l.rc")"
  elif ! lc_up "$port"; then echo "weevilsd no longer answers on $port after the update"
  elif newer_was_out "$l" && [ "$o" != moved ]; then echo "a newer version was out and the install did not move to it"
  elif [ "$o" = moved ] && ! case $(cat "$LC_TMP/$l.newer") in "$(cat "$LC_TMP/$l.to")"*) true ;; *) false ;; esac; then echo "moved, but not to the newest version"
  fi
}
# Nothing newer out: the step proves only that the run ends calmly, and says why nothing moved.
not_proved() {
  local w; w=$(tr '\n' ' ' <"$LC_TMP/$1.said" | cut -c1-120)
  printf 'note: nothing newer out on %s, a move is not proved here (%s); ' "$(source_desc)" "${w:-the updater had nothing to say}"
}

# ---------------------------------------------------------------- the steps
s_preflight() {
  if lc_wait_up "$port" 60; then lc_pass "weevilsd answers on $port; version $(version) in $dir; updates: $(source_desc)"
  else lc_fail "weevilsd does not answer on $port before the lifecycle starts ($dir)"; fi
}

s_update_modified() {
  local f t0 mark='<!-- changed by hand (lifecycle test) -->'
  [ -x "$HOME/.local/bin/weevils-update" ] || { lc_fail "no ~/.local/bin/weevils-update"; return; }
  for f in README.md LICENSE install.sh; do g ls-files --error-unmatch "$f" >/dev/null 2>&1 && break; done
  printf '\n%s\n' "$mark" >>"$dir/$f"
  t0=$(date +%s)
  run_update modified
  local took=$(($(date +%s) - t0))s o why kept=no
  o=$(cat "$LC_TMP/modified.outcome")
  grep -qF -- "$mark" "$dir/$f" && kept=yes
  g checkout -q -- "$f" 2>/dev/null || true
  local acc
  acc="$f changed by hand, still there after: $kept; $(account modified "$took")"
  why=$(update_broken modified)
  if [ -n "$why" ]; then lc_fail "$why; $acc"
  elif [ "$o" = left-alone ] && [ ! -s "$LC_TMP/modified.foryou" ]; then lc_fail "a modified install is left alone, said only in update.log; $acc"
  elif [ "$o" = moved ] && [ -n "$(ustate kept_branch)" ] && [ ! -s "$LC_TMP/modified.foryou" ]; then lc_fail "the change was set aside on $(ustate kept_branch) and the person was not told; $acc"
  elif [ "$o" = moved ] && [ -z "$(ustate kept_branch)" ] && [ "$kept" = no ]; then lc_fail "moved, and the change made by hand is gone; $acc"
  elif ! newer_was_out modified && [ "$kept" = no ]; then lc_fail "the change made by hand is gone; $acc"
  elif ! newer_was_out modified; then lc_pass "$(not_proved modified)$acc"
  else lc_pass "$acc"; fi
}

s_update_untracked() {
  local t0 note=$dir/lifecycle-untracked-note.txt
  echo "a file of the person's own" >"$note"
  t0=$(date +%s)
  run_update untracked
  local took=$(($(date +%s) - t0))s o kept=yes why
  o=$(cat "$LC_TMP/untracked.outcome")
  [ -f "$note" ] || kept=no
  rm -f "$note"
  local acc
  acc="untracked file kept: $kept; $(account untracked "$took")"
  why=$(update_broken untracked)
  if [ -n "$why" ]; then lc_fail "$why; $acc"
  elif [ "$kept" = no ]; then lc_fail "the update removed a file of the person's own; $acc"
  elif [ "$o" = left-alone ]; then lc_fail "an untracked file alone keeps the install from updating; $acc"
  elif ! newer_was_out untracked; then lc_pass "$(not_proved untracked)$acc"
  else lc_pass "$acc"; fi
}

s_update_clean() {
  local t0 why
  t0=$(date +%s)
  run_update clean
  local took=$(($(date +%s) - t0))s o
  o=$(cat "$LC_TMP/clean.outcome")
  local acc
  acc=$(account clean "$took")
  why=$(update_broken clean)
  if [ -n "$why" ]; then lc_fail "$why; $acc"
  elif older_release clean; then lc_pass "older release refused, forward update not proved here. $acc"
  elif [ -s "$LC_TMP/clean.newer" ] && ! case $(cat "$LC_TMP/clean.newer") in "$(cat "$LC_TMP/clean.to")"*) true ;; *) false ;; esac; then lc_fail "not on the newest version after the update; $acc"
  elif [ ! -s "$LC_TMP/clean.newer" ] && [ "$o" != up-to-date ] && [ ! -s "$LC_TMP/clean.said" ]; then lc_fail "nothing newer and no word on why; $acc"
  elif [ ! -s "$LC_TMP/clean.newer" ]; then lc_pass "$(not_proved clean)$acc"
  else lc_pass "$acc"; fi
}

s_node() {
  local n
  n=$(lc_server_node)
  case $n in
    "$data/node/"*) lc_pass "the server runs on $(printf '%s' "$n" | sed "s|$HOME|~|") ($("$n" -v 2>/dev/null))" ;;
    '') lc_fail "no weevils server process found" ;;
    *) lc_fail "the server runs on $n, not on weevils' own Node.js ($data/node/)" ;;
  esac
}

# The person's Claude Code conversations: one checksum line per file.
convs() { find "$HOME/.claude/projects" -type f -name '*.jsonl' 2>/dev/null | LC_ALL=C sort | while IFS= read -r f; do cksum "$f"; done; }

s_uninstall() {
  [ -f "$dir/install.sh" ] || { lc_fail "no $dir/install.sh"; return; }
  # A conversation of the person's own, in case this machine has none yet.
  local probe=$HOME/.claude/projects/-lifecycle-probe rc left=''
  mkdir -p "$probe"
  [ -f "$probe/0b5e8c1e-0000-4000-8000-0000000011fe.jsonl" ] ||
    printf '{"type":"user","sessionId":"0b5e8c1e-0000-4000-8000-0000000011fe","cwd":"%s","message":{"role":"user","content":"hello"}}\n' "$HOME" >"$probe/0b5e8c1e-0000-4000-8000-0000000011fe.jsonl"
  convs >"$LC_TMP/convs0"
  lc_bounded $((un_s - 30)) "$LC_TMP/uninstall.out" "$dir/install.sh" --yes --uninstall
  rc=$?
  lc_mask <"$LC_TMP/uninstall.out" >"$LC_OUT/logs/uninstall-output.log"
  [ "$rc" != 124 ] || { lc_fail "install.sh --uninstall did not end within $((un_s - 30))s"; return; }
  sleep 2
  convs >"$LC_TMP/convs1"
  local c
  for c in wv weevils weevils-service weevils-hook weevils-update weevilsd; do [ ! -e "$HOME/.local/bin/$c" ] || left="$left ~/.local/bin/$c,"; done
  local u units=''
  for u in "$HOME"/.config/systemd/user/weevils*; do [ ! -e "$u" ] || units="$units ${u##*/}"; done
  [ -z "$units" ] || left="$left systemd units:$units,"
  if command -v systemctl >/dev/null 2>&1 && [ -d /run/systemd/system ] && systemctl --user is-active --quiet weevilsd 2>/dev/null; then left="$left weevilsd still active,"; fi
  ls "$HOME"/Library/LaunchAgents/com.github.sc4rville.weevils*.plist >/dev/null 2>&1 && left="$left launchd agents,"
  [ "$(uname -s)" != Darwin ] || ! launchctl list 2>/dev/null | grep -q 'com\.github\.sc4rville\.weevils' || left="$left a launchd job still loaded,"
  [ "$(uname -s)" = Darwin ] || ! command -v crontab >/dev/null 2>&1 || ! crontab -l 2>/dev/null | grep -q 'weevils' || left="$left a crontab line,"
  lc_server_running && left="$left a server process,"
  lc_listening "$port" && left="$left port $port still taken,"
  lc_up "$port" && left="$left something answers on $port,"
  grep -qs 'weevils-hook' "$HOME/.claude/settings.json" && left="$left weevils hooks in ~/.claude/settings.json,"
  local kept=''
  [ -s "$HOME/.config/weevils/secret" ] && [ -f "$conf" ] || kept=' (settings or access code gone without --purge)'
  if [ "$rc" != 0 ]; then lc_fail "install.sh --uninstall ended with code $rc"
  elif ! diff "$LC_TMP/convs0" "$LC_TMP/convs1" >/dev/null; then lc_fail "the person's Claude Code conversations changed: $(diff "$LC_TMP/convs0" "$LC_TMP/convs1" | grep '^[<>]' | head -3 | tr '\n' ' ')"
  elif [ -n "$left" ]; then lc_fail "left behind:${left%,}"
  elif [ -n "$kept" ]; then lc_fail "service, commands and units gone, but$kept"
  else lc_pass "service, units, commands and hooks gone, port $port free, $(wc -l <"$LC_TMP/convs1" | tr -d ' ') conversation file(s) untouched, settings kept"; fi
}

s_reinstall() {
  local stub=$LC_TMP/bin rc st
  # The line ends by opening the app in this computer's browser: a stand-in records it instead.
  mkdir -p "$stub"
  printf '#!/bin/sh\nprintf "%%s\\n" "$*" >>"%s/opened.txt"\n' "$LC_TMP" >"$stub/open"
  printf '#!/bin/sh\nprintf "%%s\\n" "$*" >>"%s/opened.txt"\n' "$LC_TMP" >"$stub/xdg-open"
  chmod 755 "$stub/open" "$stub/xdg-open"
  # A fresh terminal: its PATH, no CI or test variables (the line is pasted by a person).
  local path=$stub:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin
  [ ! -d /opt/homebrew/bin ] || path=$path:/opt/homebrew/bin
  lc_bounded $((re_s - 60)) "$LC_TMP/line.out" env -i HOME="$HOME" USER="$(id -un)" LOGNAME="$(id -un)" SHELL="${SHELL:-/bin/bash}" \
    TMPDIR="${TMPDIR:-/tmp}" LANG=en_US.UTF-8 TERM=xterm-256color PATH="$path" ${XDG_RUNTIME_DIR:+XDG_RUNTIME_DIR=$XDG_RUNTIME_DIR} ${DBUS_SESSION_BUS_ADDRESS:+DBUS_SESSION_BUS_ADDRESS=$DBUS_SESSION_BUS_ADDRESS} \
    /bin/sh -c "curl -fsSL '$base' | sh${line_opts:+ -s -- $line_opts}"
  rc=$?
  LC_SECRET=$(cat "$HOME/.config/weevils/secret" 2>/dev/null || echo "$LC_SECRET")
  lc_mask <"$LC_TMP/line.out" >"$LC_OUT/logs/reinstall-line.log"
  lc_mask <"$HOME/weevils-install.log" >"$LC_OUT/logs/reinstall-weevils-install.log" 2>/dev/null || true
  [ "$rc" != 124 ] || { lc_fail "the public line did not end within $((re_s - 60))s"; return; }
  st=$(sed -n '/^--- weevils summary ---$/,/^--- end ---$/p' "$HOME/weevils-install.log" 2>/dev/null | sed -n 's/^status=//p' | tail -1)
  if [ "$rc" != 0 ]; then lc_fail "the public line ended with code $rc: $(grep . "$LC_OUT/logs/reinstall-line.log" | tail -2 | tr '\n' ' ')"
  elif [ "${st:-}" != ok ]; then lc_fail "the installer's summary says status=${st:-nothing}"
  elif ! lc_wait_up "$port" 120; then lc_fail "weevilsd does not answer on $port after the new install"
  elif ! curl -sf -m 10 "http://127.0.0.1:$port/" | grep -qi '<div id="root"'; then lc_fail "the app (onboarding) is not served on $port"
  elif ! "$HOME/.local/bin/weevils-service" status 2>&1 | grep -Eq 'weevilsd: (running|active)'; then lc_fail "weevils-service status does not say running: $("$HOME/.local/bin/weevils-service" status 2>&1 | head -2 | tr '\n' ' ')"
  else lc_pass "status=ok, service back ($("$HOME/.local/bin/weevils-service" mode 2>/dev/null)), the app answers on $port; version $(version)"; fi
}

want preflight && lc_step preflight "the service answers before anything" 90 s_preflight
want update-modified && lc_step update-modified "update over a modified install" "$upd_s" s_update_modified
want update-untracked && lc_step update-untracked "update with an untracked file" "$upd_s" s_update_untracked
want update-clean && lc_step update-clean "update, nothing changed" "$upd_s" s_update_clean
want node-after-update && lc_step node-after-update "its own Node.js after the update" 30 s_node
want uninstall && lc_step uninstall "install.sh --uninstall" "$un_s" s_uninstall
want reinstall && lc_step reinstall "the same public line again" "$re_s" s_reinstall
want node-after-reinstall && lc_step node-after-reinstall "its own Node.js after the new install" 30 s_node
lc_finish

# A verdict on the last line, like the other harnesses: a failed step fails the run; a blocked one (stopped at its
# bound) is in the results and said here, without failing the run on its own.
fails=$(grep -c '"result":"fail"' "$out/lifecycle.json")
blocked=$(grep -c '"result":"blocked"' "$out/lifecycle.json")
[ -z "${GITHUB_STEP_SUMMARY:-}" ] || { echo "## weevils after its install ($LC_PLATFORM $LC_ARCH)"; echo; cat "$out/lifecycle.md"; } >>"$GITHUB_STEP_SUMMARY"
if [ "$fails" != 0 ]; then echo "FAIL ($fails failed, $blocked blocked)"; exit 1; fi
if [ "$blocked" != 0 ]; then echo "PASS with $blocked blocked step(s)"; else echo "PASS"; fi
