# shellcheck shell=bash
# Endpoint Security's watch of every file access, sourced by test/macos/fresh-install.sh and test/macos/es-bench.sh.
#
#   . test/macos/es-watch.sh
#   es_watch_start <dir> <watched regex> <kept.ndjson> <node> [groups] [nice] [sink]
#   es_watch_get <dir> <key>      one figure of the merged stats ('' before any): events, lost, byType, clients…
#   es_watch_cpu                  the CPU seconds the eslogger clients used so far
#   es_watch_stop <dir>           stops every client and waits for their last count
#
# Endpoint Security queues NOTIFY events per client and drops them silently (the only trace is a gap in their sequence
# numbers, which test/macos/es-filter.mjs counts). Measured on both runners with test/macos/es-bench.sh (2026-12-11):
# one client per type loses more than one client for all of them (16 % against 7 %), a raised priority or writing
# straight to disk changes nothing, the reader uses a tenth of eslogger's CPU, and a client of opens alone, 0.2 s behind
# and nearly idle, still showed 58 % of them as gaps: the kernel drops them, not a slow reader. So: one client by
# default; groups, priority and a disk sink stay here for measuring.
# [groups]: comma-separated, each a space-separated list of eslogger event types (default: WVCI_ES_GROUPS, else one
# client for open, readdir, stat, access and getattrlist). [nice]: the clients' and readers' nice value (default
# WVCI_ES_NICE, else 0). [sink] file: eslogger writes straight to <dir>/raw-<n>.ndjson, no reader (eslogger alone).

ES_WATCH_GROUPS_DEFAULT='open readdir stat access getattrlist'

es_watch_start() {
  local dir=$1 re=$2 kept=$3 node=$4 groups=${5:-${WVCI_ES_GROUPS:-$ES_WATCH_GROUPS_DEFAULT}} prio=${6:-${WVCI_ES_NICE:-0}} sink=${7:-filter}
  local i=0 g up='' me
  me=$(id -un)
  ES_WATCH_NODE=$node
  mkdir -p "$dir"
  : >"$kept"
  [ "$prio" = 0 ] || up="nice -n $prio"
  local IFS=,
  for g in $groups; do
    i=$((i + 1))
    printf '%s\n' "$g" >"$dir/client-$i"
    # shellcheck disable=SC2086 # one word per event type; $up is a command and its arguments
    if [ "$sink" = file ]; then
      # shellcheck disable=SC2024 # the file is the user's own: only eslogger needs root
      (IFS=' '; sudo -n $up eslogger $g >"$dir/raw-$i.ndjson" 2>"$dir/eslogger-$i.err") &
    elif [ -n "$up" ]; then
      (IFS=' '; sudo -n $up eslogger $g 2>"$dir/eslogger-$i.err" | sudo -n $up sudo -n -u "$me" "$node" test/macos/es-filter.mjs "$re" "$kept" "$dir/stats-$i.json" "$g") &
    else
      (IFS=' '; sudo -n eslogger $g 2>"$dir/eslogger-$i.err" | "$node" test/macos/es-filter.mjs "$re" "$kept" "$dir/stats-$i.json" "$g") &
    fi
  done
}

es_watch_get() {
  "$ES_WATCH_NODE" test/macos/es-filter.mjs --get "$2" "$1"/stats-*.json 2>/dev/null
}

es_watch_cpu() {
  ps -axo time=,comm= | awk '$2 ~ /(^|\/)eslogger$/ { n = split($1, p, ":"); s = 0; for (k = 1; k <= n; k++) s = s * 60 + p[k]; t += s } END { printf "%.0f", t }'
}

es_watch_stop() {
  local dir=$1 _
  sudo -n pkill -x eslogger 2>/dev/null || true
  # Each reader ends with its eslogger's stream and writes its last count.
  for _ in $(seq 1 40); do
    [ "$(es_watch_get "$dir" 'done')" = true ] && break
    ls "$dir"/stats-*.json >/dev/null 2>&1 || break
    sleep 0.5
  done
}
