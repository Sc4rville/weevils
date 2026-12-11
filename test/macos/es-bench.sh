#!/bin/bash
# How many file events Endpoint Security loses, setup by setup, under the same synthetic load: one eslogger client or
# several (test/macos/es-watch.sh), at normal or raised priority, read by test/macos/es-filter.mjs or written straight
# to disk. Made for GitHub's macOS runners (passwordless sudo), to choose the watch's setup in minutes instead of a
# whole install per try.
#
#   WVCI_NODE=<node> /bin/bash test/macos/es-bench.sh [seconds of load, default 45]
#   WVCI_ES_BENCH_SETUPS='name|groups|nice|sink[|seconds];…'   the setups to compare (default below); 0 s: idle
#
# The load: reads of every file under /usr/share, walks of /System/Library, copies of the man pages, a recursive
# listing of /Applications, and one busy CPU. A canary file is written and read in Pictures every 2 s; a last one is
# waited for after the load (60 s at most). And a burst every 2 s: 200 files made before the watch, read at once by
# one cat. How many of those reads come through is the ground truth the sequence gaps are checked against.
# Results in $WVCI_OUT/summary.md.
set -uo pipefail
cd "$(dirname "$0")/../.." || exit 1
. test/macos/es-watch.sh
node=${WVCI_NODE:-$(command -v node)}
out=${WVCI_OUT:-${RUNNER_TEMP:-/tmp}/mac-install}
secs=${1:-45}
mkdir -p "$out"
work=$(mktemp -d "${TMPDIR:-/tmp}/esbench.XXXXXX")
pics="$HOME/Pictures/es-bench"
mkdir -p "$pics"
watched="Pictures(\\\\/|/)es-bench"
all='open readdir stat access getattrlist'
setups=${WVCI_ES_BENCH_SETUPS:-"one client|$all|0|filter;one client, nice -20|$all|-20|filter;one per type|open,readdir,stat,access,getattrlist|0|filter;one per type, nice -20|open,readdir,stat,access,getattrlist|-20|filter;four, nice -20|open,readdir,stat,access getattrlist|-20|filter;one per type, nice -20, to disk|open,readdir,stat,access,getattrlist|-20|file"}

load() { # load <seconds>: every worker killed at the end
  local pids='' p
  (while :; do find /usr/share -type f -print0 2>/dev/null | xargs -0 cat >/dev/null 2>&1; done) & pids="$pids $!"
  (while :; do find /System/Library -name '*.plist' >/dev/null 2>&1; done) & pids="$pids $!"
  (while :; do cp -R /usr/share/man "$work/copy" 2>/dev/null; rm -rf "$work/copy"; done) & pids="$pids $!"
  (while :; do ls -lR /Applications >/dev/null 2>&1; done) & pids="$pids $!"
  (yes >/dev/null) & pids="$pids $!"
  sleep "$1"
  for p in $pids; do pkill -P "$p" 2>/dev/null; kill "$p" 2>/dev/null; done
  # shellcheck disable=SC2086 # the workers only: a bare wait would wait for the watch too
  wait $pids 2>/dev/null
  rm -rf "$work/copy"
}

{
  echo "## eslogger under load: $(sw_vers -productVersion) $(uname -m), $(sysctl -n hw.ncpu) CPUs, ${secs} s of load per setup"
  echo
  echo '| setup | events | lost | lost % | lost by type | max lag s | canaries | burst reads seen | eslogger CPU s | readers CPU s | last canary after s |'
  echo '|---|---|---|---|---|---|---|---|---|---|---|'
} >"$work/table"

n=0
IFS=';' read -r -a list <<<"$setups"
for setup in "${list[@]}"; do
  n=$((n + 1))
  IFS='|' read -r name groups prio sink load_s <<<"$setup"
  load_s=${load_s:-$secs}
  if [ "$sink" = file ] && [ "$(df -g "$work" | awk 'NR == 2 { print $4 }')" -lt 30 ]; then
    echo "| $name | skipped: less than 30 GB free |" >>"$work/table"; continue
  fi
  dir=$work/s$n kept=$work/s$n.kept
  echo "== $name ($groups, nice $prio, $sink, ${load_s} s)"
  # The bursts' files, made before the watch: 30 batches of 200.
  for b in $(seq 1 30); do mkdir -p "$pics/s$n-b$b"; (cd "$pics/s$n-b$b" && for f in $(seq 1 200); do echo x >"r$f.txt"; done); done
  cpu0=$(es_watch_cpu)
  es_watch_start "$dir" "$watched" "$kept" "$node" "$groups" "$prio" "$sink"
  c=0 live=0
  for _ in $(seq 1 60); do
    c=$((c + 1)); echo x >"$pics/s$n-c$c.heic"; cat "$pics/s$n-c$c.heic" >/dev/null; sleep 1
    if { cat "$kept" "$dir"/raw-*.ndjson 2>/dev/null || :; } | grep -q "s$n-c[0-9]*\.heic"; then live=1; break; fi
  done
  echo "   live: $live after $c s"
  (b=0; while :; do sleep 2; c2=$(cat "$work/c" 2>/dev/null || echo 1000); c2=$((c2 + 1)); echo "$c2" >"$work/c"; echo x >"$pics/s$n-c$c2.heic"; cat "$pics/s$n-c$c2.heic" >/dev/null
    b=$((b + 1)); [ "$b" -gt 30 ] || { cat "$pics/s$n-b$b"/*.txt >/dev/null; echo "$b" >"$work/b"; }; done) &
  canary_pid=$!
  echo 1000 >"$work/c"; echo 0 >"$work/b"
  if [ "$load_s" = 0 ]; then sleep 30; else load "$load_s"; fi
  kill "$canary_pid" 2>/dev/null; wait "$canary_pid" 2>/dev/null
  last=$(($(cat "$work/c") + 1)); echo x >"$pics/s$n-c$last.heic"; cat "$pics/s$n-c$last.heic" >/dev/null
  drain=0
  while [ "$drain" -lt 60 ] && ! { cat "$kept" "$dir"/raw-*.ndjson 2>/dev/null || :; } | grep -q "s$n-c$last\.heic"; do sleep 1; drain=$((drain + 1)); done
  cpu=$(($(es_watch_cpu) - cpu0))
  es_watch_stop "$dir"
  if [ "$sink" = file ]; then
    i=0
    for raw in "$dir"/raw-*.ndjson; do
      i=$((i + 1))
      "$node" test/macos/es-filter.mjs "$watched" "$kept" "$dir/stats-$i.json" "$(cat "$dir/client-$i")" <"$raw"
      echo "   $(basename "$raw"): $(du -h "$raw" | cut -f1)"
      rm -f "$raw"
    done
  fi
  total=$(es_watch_get "$dir" events) lost=$(es_watch_get "$dir" lost)
  seen=$(grep -o "s$n-c1[0-9][0-9][0-9]\.heic" "$kept" 2>/dev/null | sort -u | wc -l | tr -d ' ')
  bursts=$(cat "$work/b")
  bseen=$(grep '"open"' "$kept" 2>/dev/null | grep -F '\/bin\/cat"' | grep -oE "s$n-b[0-9]+[^r]{1,2}r[0-9]+\.txt" | sort -u | wc -l | tr -d ' ')
  pct=$(awk -v l="${lost:-0}" -v t="${total:-0}" 'BEGIN { printf "%.2f", (l + t) ? 100 * l / (l + t) : 0 }')
  # shellcheck disable=SC2016 # JavaScript
  bytype=$(es_watch_get "$dir" byType | "$node" -e 'const t = JSON.parse(require("fs").readFileSync(0, "utf8") || "{}"); console.log(Object.entries(t).map(([k, v]) => `${k} ${v.lost}/${v.events + v.lost}`).join(", "))' 2>/dev/null)
  readers=$(es_watch_get "$dir" clients | "$node" -e 'const c = JSON.parse(require("fs").readFileSync(0, "utf8") || "[]"); console.log(Math.round(c.reduce((s, x) => s + (x.cpuS || 0), 0)))' 2>/dev/null)
  [ "$sink" = file ] && readers="(after)"
  echo "| $name | $total | $lost | $pct | $bytype | $(es_watch_get "$dir" maxLagS) | $seen of $((last - 1000)) | $bseen of $((bursts * 200)) | $cpu | $readers | $drain$([ "$drain" -lt 60 ] || echo ' (not seen)') |" | tee -a "$work/table"
  cat "$dir"/eslogger-*.err 2>/dev/null | sort | uniq -c | sort -rn | head -3 | sed 's/^/   err: /'
  rm -rf "$pics"/s"$n"-* "$kept"
  sleep 5
done
cat "$work/table" >"$out/summary.md"
[ -z "${GITHUB_STEP_SUMMARY:-}" ] || cat "$out/summary.md" >>"$GITHUB_STEP_SUMMARY"
cat "$out/summary.md"
rm -rf "$work" "$pics"
