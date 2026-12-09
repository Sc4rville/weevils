# shellcheck shell=bash
# Shared by the lifecycle scripts (sourced): bounded steps, each recorded as pass, fail or blocked with its duration,
# and the results written as JSON and as a markdown table after every step (a run cut short still leaves them).
# Portable: macOS's /bin/bash 3.2 and BSD tools as well as Linux. Nothing here prints a secret: lc_mask hides the
# access code (LC_SECRET) and any login link's #k=… before a line reaches a log or the results.
#
#   lc_init <out dir> <name>        results in <out>/<name>.json and <out>/<name>.md
#   lc_step <id> <title> <seconds> <function> [args…]
#                                   runs the function in its own process group; past <seconds> the whole group is
#                                   stopped and the step is BLOCKED. The function ends with lc_pass/lc_fail "<detail>"
#                                   (no word at all: fail). Its output goes to <out>/logs/<id>.log, masked.
#   lc_bounded <seconds> <log> cmd… the same bound for one command inside a step; 124 when it was stopped.

LC_SECRET=${LC_SECRET:-}
lc_now() { date -u +%Y-%m-%dT%H:%M:%SZ; }
lc_mask() {
  if [ -n "$LC_SECRET" ]; then sed -e "s/$LC_SECRET/***/g" -e 's/#k=[A-Za-z0-9_-]*/#k=***/g'
  else sed -e 's/#k=[A-Za-z0-9_-]*/#k=***/g'; fi
}
# One line of JSON string content: control characters out, backslashes and quotes escaped.
lc_json_str() { printf '%s' "$1" | tr '\t\n\r' '   ' | tr -d '\000-\010\013\014\016-\037' | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g'; }

lc_init() {
  LC_OUT=$1 LC_NAME=$2
  mkdir -p "$LC_OUT/logs"
  LC_STARTED=$(lc_now)
  LC_STEPS=$LC_OUT/.$LC_NAME.steps
  : >"$LC_STEPS"
  : >"$LC_STEPS.md"
  LC_PLATFORM=$(uname -s | tr '[:upper:]' '[:lower:]')
  [ "$LC_PLATFORM" != darwin ] || LC_PLATFORM=macos
  LC_ARCH=$(uname -m)
  LC_TMP=$LC_OUT/.tmp-$LC_NAME
  rm -rf "$LC_TMP"; mkdir -p "$LC_TMP"
  lc_write
}

# lc_record <id> <title> <pass|fail|blocked> <seconds> <detail>
lc_record() {
  local detail r
  detail=$(printf '%s' "$5" | lc_mask | cut -c1-600)
  printf '{"id":"%s","title":"%s","result":"%s","seconds":%s,"detail":"%s"}\n' \
    "$(lc_json_str "$1")" "$(lc_json_str "$2")" "$3" "${4:-0}" "$(lc_json_str "$detail")" >>"$LC_STEPS"
  case $3 in pass) r=PASS ;; fail) r='**FAIL**' ;; *) r='**BLOCKED**' ;; esac
  printf '| %s · %s | %s | %s | %s |\n' "$1" "$2" "$r" "${4:-0}" "$(printf '%s' "$detail" | tr '\n' ' ' | sed 's/|/\\|/g')" >>"$LC_STEPS.md"
  printf '  %-7s %-24s %4ss  %s\n' "$(printf '%s' "$3" | tr '[:lower:]' '[:upper:]')" "$1" "${4:-0}" "$(printf '%s' "$detail" | cut -c1-160)"
  lc_write
}

lc_write() {
  local f=$LC_OUT/$LC_NAME.json first=1 line
  {
    printf '{"platform":"%s","arch":"%s","startedAt":"%s","endedAt":"%s","steps":[' "$LC_PLATFORM" "$LC_ARCH" "$LC_STARTED" "$(lc_now)"
    while IFS= read -r line; do
      [ "$first" = 1 ] || printf ','
      first=0
      printf '\n  %s' "$line"
    done <"$LC_STEPS"
    printf '\n]}\n'
  } >"$f.tmp" && mv -f "$f.tmp" "$f"
  { printf '| step | result | seconds | detail |\n|---|---|---|---|\n'; cat "$LC_STEPS.md"; } >"$LC_OUT/$LC_NAME.md"
}

lc_pass() { printf 'pass' >"$LC_TMP/res"; printf '%s' "$*" >"$LC_TMP/detail"; }
lc_fail() { printf 'fail' >"$LC_TMP/res"; printf '%s' "$*" >"$LC_TMP/detail"; }

# lc_bounded <seconds> <log> cmd… — the command in its own process group (set -m), stopped whole past <seconds>.
lc_bounded() {
  local secs=$1 log=$2 pid n=0 rc
  shift 2
  set -m
  "$@" >"$log" 2>&1 </dev/null &
  pid=$!
  set +m
  # Every group started inside a step is noted: a step stopped past its bound stops them all (lc_step).
  [ -z "${LC_TMP:-}" ] || echo "$pid" >>"$LC_TMP/groups"
  while kill -0 "$pid" 2>/dev/null; do
    if [ "$n" -ge $((secs * 2)) ]; then
      kill -TERM -- "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null
      sleep 3
      kill -KILL -- "-$pid" 2>/dev/null || kill -KILL "$pid" 2>/dev/null
      wait "$pid" 2>/dev/null
      return 124
    fi
    sleep 0.5
    n=$((n + 1))
  done
  wait "$pid"
  rc=$?
  return $rc
}

lc_step() {
  local id=$1 title=$2 secs=$3 start rc res detail log
  shift 3
  log=$LC_OUT/logs/$id.log
  rm -f "$LC_TMP/res" "$LC_TMP/detail" "$LC_TMP/groups"
  start=$(date +%s)
  lc_bounded "$secs" "$LC_TMP/step.log" "$@"
  rc=$?
  if [ "$rc" = 124 ]; then
    local g
    for g in $(cat "$LC_TMP/groups" 2>/dev/null); do kill -KILL -- "-$g" 2>/dev/null || true; done
  fi
  lc_mask <"$LC_TMP/step.log" >"$log" 2>/dev/null || true
  if [ "$rc" = 124 ]; then
    res=blocked
    detail="no outcome within ${secs}s, stopped; last words: $(grep . "$log" 2>/dev/null | tail -2 | tr '\n' ' ' | cut -c1-200)"
  else
    res=$(cat "$LC_TMP/res" 2>/dev/null || echo fail)
    detail=$(cat "$LC_TMP/detail" 2>/dev/null || echo "the step ended (code $rc) without a verdict")
  fi
  lc_record "$id" "$title" "$res" "$(($(date +%s) - start))" "$detail"
}

lc_finish() { lc_write; rm -rf "$LC_TMP" "$LC_STEPS" "$LC_STEPS.md"; }

# lc_wait_up <port> [seconds] — weevilsd answers on 127.0.0.1:<port>.
lc_up() { curl -sf -m 3 -o /dev/null "http://127.0.0.1:$1/api/me"; }
lc_wait_up() { local n=0; while ! lc_up "$1" && [ "$n" -lt "${2:-60}" ]; do sleep 1; n=$((n + 1)); done; lc_up "$1"; }

# lc_server_node — the program the weevils server runs on, its real path (empty: no server running). Linux reads
# /proc; a Mac reads ps, where weevils' launcher or a copy of node can run it: the node named on its command line.
lc_server_node() {
  local p cmd w real=''
  if [ -d /proc/self ] && [ -r /proc/self/cmdline ]; then
    for p in /proc/[0-9]*; do
      cmd=$(tr '\0' ' ' <"$p/cmdline" 2>/dev/null) || continue
      case $cmd in *' server/index.ts'*) ;; *) continue ;; esac
      real=$(readlink "$p/exe" 2>/dev/null || true)
      # Without systemd, weevils-service runs the server inside a small sh loop (a role change of the core restarts it):
      # that loop names server/index.ts too, but the server is its child. Only a program that is not a shell counts.
      case ${real##*/} in sh|dash|bash|ash|busybox) real=''; continue ;; esac
      [ -n "$real" ] && break
    done
  else
    for p in $(pgrep -f 'server/index.ts' 2>/dev/null); do
      cmd=$(ps -o command= -p "$p" 2>/dev/null) || continue
      for w in $cmd; do case $w in */node) real=$w; break ;; esac; done
      [ -n "$real" ] && break
    done
    # ~/.local/bin/node is a link install.sh makes to weevils' own: the file it points to, past every link.
    [ -z "$real" ] || real=$(lc_realpath "$real")
  fi
  printf '%s' "$real"
}

# lc_realpath <file> — its real path, every symlink followed (no realpath on older macOS, no readlink -f on BSD).
lc_realpath() {
  local p=$1 t n=0
  while [ -L "$p" ] && [ "$n" -lt 40 ]; do
    t=$(readlink "$p") || break
    case $t in /*) p=$t ;; *) p=$(dirname "$p")/$t ;; esac
    n=$((n + 1))
  done
  printf '%s/%s' "$(cd "$(dirname "$p")" 2>/dev/null && pwd -P)" "$(basename "$p")"
}

# lc_server_running — any process running the weevils server (server/index.ts).
lc_server_running() {
  local p cmd
  if [ -d /proc/self ] && [ -r /proc/self/cmdline ]; then
    for p in /proc/[0-9]*; do
      cmd=$(tr '\0' ' ' <"$p/cmdline" 2>/dev/null) || continue
      case $cmd in *' server/index.ts'*) return 0 ;; esac
    done
    return 1
  fi
  pgrep -f 'server/index.ts' >/dev/null 2>&1
}

# lc_listening <port> — something listens on that TCP port (Linux: /proc/net; a Mac: netstat, never lsof, whose walk
# through every open file macOS reports as reads of private folders: server/mac-net.ts).
lc_listening() {
  local hex
  if [ -r /proc/net/tcp ]; then
    hex=$(printf '%04X' "$1")
    awk -v p=":$hex" 'substr($2, length($2) - 4) == p && $4 == "0A" { f = 1 } END { exit f ? 0 : 1 }' /proc/net/tcp /proc/net/tcp6 2>/dev/null
  elif [ -x /usr/sbin/netstat ]; then
    /usr/sbin/netstat -anl -p tcp 2>/dev/null | awk -v p="$1" '$1 ~ /^tcp/ && $6 == "LISTEN" && substr($4, length($4) - length(p)) == "." p { f = 1 } END { exit !f }'
  else
    lc_up "$1"
  fi
}
