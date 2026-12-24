#!/bin/bash
# A new user's first install on a clean Mac, the way they do it: the public line pasted in Terminal
# (`curl -fsSL https://tryweevils.scarville.tech | sh`), with no Node.js on the PATH. Made for GitHub's macOS
# runners (.github/workflows/mac-install.yml): it installs into the real HOME of whoever runs it.
#
#   /bin/bash test/macos/fresh-install.sh
#   WVCI_OUT=<dir>       where the evidence goes (default $RUNNER_TEMP/mac-install): screenshot, logs, file report
#   WVCI_MINUTES=<n>     how long weevils runs on its own after the install, watched (default 5: its first scans)
#   WVCI_LINK=1          the line as is, which claims a phone address on the official relay; default: --no-link, so
#                        the CI leaves no address behind (the onboarding is the same, minus the phone's address)
#   WVCI_SOURCE=release  the released code from https://tryweevils.scarville.tech itself; default: this checkout's
#                        HEAD, served by a local copy of the setup service (test/macos/get-service.mjs), same script
#
# What it checks, each a PASS or FAIL line, all of them in $WVCI_OUT/summary.md:
#   the install completes · the service answers on its port · weevils-service status and logs are clean · weevils runs
#   on its own Node.js · nothing opens or lists Music, Downloads, Desktop, Documents, Pictures, Movies or the private
#   parts of ~/Library: weevils' service traced process by process (a Seatbelt profile that only reports, in this CI
#   copy, test/macos/seatbelt-watch.mjs: PASS only when its planted reads all show), and the whole Mac, install
#   included, through Endpoint Security (test/macos/file-watch.mjs: PARTIAL when it lost events) · no permission request
#   from weevils (tccd's log, test/macos/tcc-watch.mjs) · no conversation copied before consent · the onboarding's first
#   screen loads (headless Chrome screenshot).
# What it cannot prove: see the end of docs/ci/mac-install.md.
set -uo pipefail
cd "$(dirname "$0")/../.." || exit 1

# Run the password regression with a simulated CLI before changing the runner's PATH.
/bin/bash test/fleet/phone.sh || exit 1

out=${WVCI_OUT:-${RUNNER_TEMP:-/tmp}/mac-install}
minutes=${WVCI_MINUTES:-5}
# An Intel Mac gets no ready-made Homebrew packages any more: tmux and its build tools (cmake…) are compiled there, over
# 50 minutes (the installer warns of an hour or more). The line gets 100 minutes and the watch after it less, within the
# Intel job's 130.
if [ "$(uname -m)" = x86_64 ]; then line_minutes=${WVCI_LINE_MINUTES:-100}; [ "$minutes" -le 2 ] || minutes=2; else line_minutes=${WVCI_LINE_MINUTES:-20}; fi
mkdir -p "$out"
work=$(mktemp -d "${TMPDIR:-/tmp}/wvci.XXXXXX")
fails=0 passes=0 failed='' results=''
user=$(id -un) uid=$(id -u)
log=$HOME/weevils-install.log
svc=$HOME/.local/bin/weevils-service
tmp=$work/out

say() { printf '\n== %s ==\n' "$*"; }
record() { results="$results
| $1 | $2 |"; }
check() { # check "description" command…
  local d=$1; shift
  if "$@" >"$tmp" 2>&1; then passes=$((passes + 1)); printf '  ok   %s\n' "$d"; record PASS "$d"
  else fails=$((fails + 1)); failed="$failed
  - $d"; printf '  FAIL %s\n' "$d"; sed 's/^/       /' "$tmp" | tail -25; record '**FAIL**' "$d"; fi
}
note() { printf '  ·    %s\n' "$*"; }
partials=0
# A check whose evidence was incomplete: no failure seen, but not a plain pass either (the summary says PARTIAL).
partial() { partials=$((partials + 1)); printf '  part %s\n' "$1"; record PARTIAL "$1"; }
secret=''
# The access code and the login link never reach the job's log nor its artifacts.
mask() { if [ -n "$secret" ]; then sed -e "s/$secret/***/g" -e 's/#k=[A-Za-z0-9_-]*/#k=***/g'; else sed -e 's/#k=[A-Za-z0-9_-]*/#k=***/g'; fi; }
sum() { sed -n '/^--- weevils summary ---$/,/^--- end ---$/p' "$log" 2>/dev/null | sed -n "s/^$1=//p" | tail -1; }
up() { curl -sf -m 3 "http://127.0.0.1:$port/api/me" >/dev/null; }
wait_up() { local n=0; while ! up && [ "$n" -lt "${1:-120}" ]; do sleep 0.5; n=$((n + 1)); done; up; }

say "the machine"
sw_vers 2>&1 | sed 's/^/  /'
note "arch $(uname -m), /bin/bash $BASH_VERSION, user $user ($uid)"
note "brew: $(command -v brew || echo none)"
note "a session on the screen (gui/$uid): $(launchctl print "gui/$uid" >/dev/null 2>&1 && echo yes || echo no)"
note "sudo without a password: $(sudo -n true 2>/dev/null && echo yes || echo no)"
note "SIP: $(csrutil status 2>&1 | head -1)"

say "a lived-in home"
# What a person's Mac holds: music and photos libraries, documents, a desktop, downloads, Apple's caches, other apps'
# data, and Claude Code conversations opened in the home folder (Terminal opens there) and in a project in Documents.
marker=WVCI-MARKER-$(date +%s)-$RANDOM
mkdir -p "$HOME/Music/Music/Media.localized/Music" "$HOME/Pictures/Photos Library.photoslibrary/originals" "$HOME/Documents/shop" "$HOME/Desktop" "$HOME/Downloads" "$HOME/Movies"
echo x >"$HOME/Music/Music/Media.localized/Music/song.m4a"; echo x >"$HOME/Pictures/Photos Library.photoslibrary/originals/a.heic"
echo x >"$HOME/Desktop/todo.txt"; echo x >"$HOME/Downloads/bank.pdf"; echo x >"$HOME/Movies/clip.mov"; echo x >"$HOME/Documents/shop/README.md"
git -C "$HOME/Documents/shop" init -q 2>/dev/null || true
mkdir -p "$HOME/Library/Caches/com.apple.Music" 2>/dev/null && echo x >"$HOME/Library/Caches/com.apple.Music/bait" 2>/dev/null || true
home_slug=$(printf '%s' "$HOME" | sed 's/[^A-Za-z0-9]/-/g'); docs_slug=$(printf '%s' "$HOME/Documents/shop" | sed 's/[^A-Za-z0-9]/-/g')
mkdir -p "$HOME/.claude/projects/$home_slug" "$HOME/.claude/projects/$docs_slug"
now=$(date -u +%Y-%m-%dT%H:%M:%SZ)
conv() { # conv <dir> <id> <cwd> <ask>
  { printf '{"type":"user","sessionId":"%s","cwd":"%s","timestamp":"%s","uuid":"%s-u","message":{"role":"user","content":"%s"}}\n' "$2" "$3" "$now" "$2" "$4"
    printf '{"type":"assistant","sessionId":"%s","cwd":"%s","timestamp":"%s","uuid":"%s-a","message":{"role":"assistant","content":[{"type":"text","text":"Done. %s"}]}}\n' "$2" "$3" "$now" "$2" "$marker"
  } >"$1/$2.jsonl"
}
conv "$HOME/.claude/projects/$home_slug" 0b5e8c1e-0000-4000-8000-00000000c0de "$HOME" "hello"
conv "$HOME/.claude/projects/$docs_slug" 0b5e8c1e-0000-4000-8000-00000000d0c5 "$HOME/Documents/shop" "fix the shop"
# And Claude Code already signed in, as most newcomers have it (its login lives in the Keychain on a Mac): weevils must
# not take it before the person connects it in the onboarding (D-12). A stand-in token, never a real one.
keychain=0
security add-generic-password -U -s 'Claude Code-credentials' -a "$user" \
  -w '{"claudeAiOauth":{"accessToken":"not-a-real-token","refreshToken":"not-a-real-token","subscriptionType":"max","expiresAt":4102444800000,"scopes":["user:inference"]}}' >/dev/null 2>&1 && keychain=1
note "a Claude sign-in found in the Keychain: $([ "$keychain" = 1 ] && echo planted || echo 'could not be written')"
# And files for planted reads, made now with the bait, long before any watch starts: a probe of eslogger (2026-12-11)
# never showed a read of files made just before it started (0 of 4 000), so the bait's age is part of the test. The
# harness reads the `wvci-aged-h-` ones during the run (how many eslogger sees measures that blind spot), a child of
# weevils' service the `wvci-aged-s-` ones (the proof that the per-process witness, below, is live).
canary_dir="$HOME/Pictures/Photos Library.photoslibrary/originals"
for i in $(seq 1 400); do echo x >"$canary_dir/wvci-aged-h-$i.heic"; echo x >"$canary_dir/wvci-aged-s-$i.heic"; done
bait_t=$(date +%s)
note "bait in Music, Pictures, Documents, Desktop, Downloads, Movies, Library/Caches/com.apple.Music; 2 conversations; 800 files for planted reads"

say "no Node.js on the PATH"
# The runner comes with Node.js; a new Mac has none. Every node, npm and npx found is renamed away. This harness keeps
# one for its own tools (the local setup service, the trace's reader), called by its full path only.
test_node=''
for n in $(which -a node 2>/dev/null); do
  r=$(/usr/bin/python3 -c 'import os,sys;print(os.path.realpath(sys.argv[1]))' "$n" 2>/dev/null || echo "$n")
  [ -n "$test_node" ] || test_node=$r
done
for t in node npm npx corepack; do
  for f in $(which -a "$t" 2>/dev/null); do sudo -n mv "$f" "$f.wvci-hidden" 2>/dev/null || mv "$f" "$f.wvci-hidden" 2>/dev/null || note "could not hide $f"; done
done
# The real file behind the first node (Homebrew's Cellar, the tool cache) stays where it is, off the PATH; when it
# was itself on the PATH, it now has the suffix.
[ -z "$test_node" ] || [ -x "$test_node" ] || test_node=$test_node.wvci-hidden
note "harness node: ${test_node:-none} ($("$test_node" -v 2>/dev/null))"
# A fresh Terminal's PATH (/etc/paths), plus a stand-in `open` first: the installer opens the app in the browser at
# the end, and the first screen is for the check to load, not for Safari to take on the runner's screen.
mkdir -p "$work/bin"
printf '#!/bin/sh\nprintf "%%s\\n" "$*" >>"%s/opened.txt"\n' "$work" >"$work/bin/open"
chmod 755 "$work/bin/open"
line_path="$work/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
check "no node, npm or npx on the PATH the line runs with" sh -c "! env -i PATH='$line_path' /bin/sh -c 'command -v node || command -v npm || command -v npx'"
[ -x "$test_node" ] || { echo "no Node.js for the harness itself: stop"; exit 2; }

say "every file access and permission request watched from now on"
# Endpoint Security: every open, listing, stat and access check on the Mac, absolute paths and processes. eslogger has
# no path filter: its whole stream goes through test/macos/es-filter.mjs, which keeps the lines under the watched places
# (eslogger writes / as \/ in its JSON, both are matched) and counts what Endpoint Security lost on the way (gaps in
# its sequence numbers: a client that falls behind loses events silently: 9 % of a real install's events on Apple
# Silicon, 36 % of its opens, on 2026-12-11). test/macos/es-watch.sh runs it, and says what was measured to help.
watched="Users(\\\\/|/)$user(\\\\/|/)(Music|Downloads|Desktop|Documents|Pictures|Movies|Library)"
files=$work/files.ndjson
es_dir=$work/es
# The types: open, readdir, stat, getattrlist and access are the reads that raise a permission prompt. lookup would also
# catch a mere probe (an existence check of a path that may not exist leaves only a lookup), but it is by far the
# noisiest, and eslogger cannot keep up with it: under a build-like load on the Intel runner it fell 219 s behind and 45
# of 88 canary reads never came through (without it: 21 s at most, every canary seen); through a real install on Apple
# Silicon, 3 million lookups of 4.1 million events, 427 s behind, 15 of 24 canaries unseen (2026-12-10). A watch that
# misses reads is worth less than one without lookups. WVCI_ES_GROUPS overrides (test/macos/es-watch.sh).
. test/macos/es-watch.sh
es_groups=${WVCI_ES_GROUPS:-$ES_WATCH_GROUPS_DEFAULT}
note "eslogger's options: $(eslogger --help 2>&1 | grep -E '^ *(--|usage|eslogger)' | tr -s ' ' | tr '\n' ' ' | cut -c1-300)"
# The bait ages before the watch starts (WVCI_BAIT_AGE seconds, default 120).
age=$(($(date +%s) - bait_t)); bait_age=${WVCI_BAIT_AGE:-120}
[ "$age" -ge "$bait_age" ] || { note "the bait ages $((bait_age - age)) s more before the watch starts"; sleep $((bait_age - age)); }
note "the bait was made $(($(date +%s) - bait_t)) s before the watch starts"
es_t0=$(date +%s)
es_watch_start "$es_dir" "$watched" "$files" "$test_node" "$es_groups"

sudo -n log stream --style ndjson --level debug --predicate 'subsystem == "com.apple.TCC"' >"$work/tcc.ndjson" 2>/dev/null &
tcc_pid=$!
# The per-process witness's reports (test/macos/seatbelt-watch.mjs): the kernel's sandbox reports, from now on.
sb_start=$(date '+%Y-%m-%d %H:%M:%S')
# shellcheck disable=SC2024 # the file is the user's own: only log needs root
sudo -n log stream --style ndjson --level debug --predicate 'subsystem == "com.apple.sandbox.reporting"' >"$work/sandbox.ndjson" 2>"$work/sandbox.err" &
sb_log_pid=$!
es() { es_watch_get "$es_dir" "$1"; } # es <key>: a figure of the clients' merged stats ('' when there are none yet)
# A canary read proves the watch sees what it should, before the line starts: a new file in Pictures, written and read,
# a new one every second until one's event comes through (3 min at most: eslogger can take long to subscribe on a slow
# runner). A new file each time: a probe on both runners (2026-12-10) saw rereads of one same file go unseen for 3 min
# while every new file's read came through. The canaries' own lines are left out of the verdict.
canaries=0
canary_read() { canaries=$((canaries + 1)); echo x >"$canary_dir/wvci-canary-$canaries.heic"; cat "$canary_dir/wvci-canary-$canaries.heic" >/dev/null; }
canary=0
while [ $(($(date +%s) - es_t0)) -lt 180 ]; do
  canary_read
  sleep 1
  grep -q 'wvci-canary-[0-9]*\.heic' "$files" 2>/dev/null && { canary=1; break; }
done
# And one every 20 s during the install and after: how many of them came through measures the watch under load.
# Each time, a file made long before the watch is read too (wvci-aged-h-<n>): the blind spot measured.
(aged=0; while :; do sleep 20; canaries=$((canaries + 1)); echo x >"$canary_dir/wvci-canary-$canaries.heic"; cat "$canary_dir/wvci-canary-$canaries.heic" >/dev/null; echo "$canaries" >"$work/canaries"
  [ "$aged" -ge 400 ] || { aged=$((aged + 1)); cat "$canary_dir/wvci-aged-h-$aged.heic" >/dev/null; echo "$aged" >"$work/aged-h"; }; done) &
canary_pid=$!
es_first=$(es firstAtMs)
note "eslogger ($es_groups): $( [ -n "$es_first" ] && echo "first event $((es_first / 1000 - es_t0)) s after its start (stamped $(es firstEventTime))" || echo 'no event yet'); $(es events) events, $(es lost) lost so far, up to $(es maxLagS) s behind"
if [ "$canary" = 1 ]; then
  check "the file watch sees a read in Pictures (eslogger, after $(($(date +%s) - es_t0)) s)" true
else
  note "the canary read is not in the watch after 3 min: judged again at the end, on all eslogger wrote"
fi
check "the permission watch runs (log stream)" kill -0 "$tcc_pid"

say "the public line"
if [ "${WVCI_SOURCE:-}" = release ]; then
  base=https://tryweevils.scarville.tech
else
  "$test_node" test/macos/get-service.mjs "$work/get" >"$work/get.out" 2>"$out/get-service.err" &
  get_pid=$!
  base=''
  for _ in $(seq 1 120); do base=$(head -1 "$work/get.out" 2>/dev/null); case $base in http*) break ;; esac; sleep 0.5; done
  check "the local setup service serves this commit ($(git rev-parse --short HEAD))" sh -c "case '$base' in http*) curl -fsSL -A curl/8 '$base' | head -1 | grep -q '^#!/bin/sh' ;; *) exit 1 ;; esac"
fi
opts=''
[ "${WVCI_LINK:-0}" = 1 ] || opts=' -s -- --no-link'
note "curl -fsSL $base | sh$opts   (in a clean environment: a fresh Terminal's PATH, no CI variables)"
start=$(date +%s)
env -i HOME="$HOME" USER="$user" LOGNAME="$user" SHELL=/bin/zsh TMPDIR="${TMPDIR:-/tmp}" LANG=en_US.UTF-8 TERM=xterm-256color PATH="$line_path" \
  /bin/sh -c "curl -fsSL '$base' | sh$opts" >"$work/line.log" 2>&1 &
line_pid=$!
# At most WVCI_LINE_MINUTES (default 20): a hung install leaves what it was doing (its processes, its log) as evidence.
limit=$((line_minutes * 60)) shown=0
while kill -0 "$line_pid" 2>/dev/null && [ $(($(date +%s) - start)) -lt "$limit" ]; do
  sleep 5
  # The installer's progress, as it goes (its own log, access code masked).
  n=$(wc -l <"$log" 2>/dev/null | tr -d ' '); n=${n:-0}
  [ "$n" -le "$shown" ] || { sed -n "$((shown + 1)),${n}p" "$log" | mask | sed 's/^/  > /'; shown=$n; }
done
if kill -0 "$line_pid" 2>/dev/null; then
  note "the line still runs after $((limit / 60)) min: its processes go to ps-at-timeout.txt"
  ps -axo pid,ppid,etime,stat,command | grep -vE ' (ps|grep) ' | mask >"$out/ps-at-timeout.txt"
  grep -E 'weevils|brew|curl|node|git|claude|install|tmux|xcode|softwareupdate|sudo' "$out/ps-at-timeout.txt" | grep -v eslogger | cut -c1-220 | sed 's/^/  | /' | head -40
  kill "$line_pid" 2>/dev/null; pkill -P "$line_pid" 2>/dev/null
  rc=124
else
  wait "$line_pid"; rc=$?
fi
took=$(($(date +%s) - start))
secret=$(cat "$HOME/.config/weevils/secret" 2>/dev/null || true)
mask <"$work/line.log" >"$out/line.log"; mask <"$log" >"$out/weevils-install.log" 2>/dev/null || true
note "exit code $rc, $took s"
tail -30 "$out/line.log" | sed 's/^/  | /'
check "the line ends well (exit code 0)" [ "$rc" = 0 ]
check "the installer's summary says status=ok on macOS" sh -c "[ '$(sum status)' = ok ] && [ '$(sum os)' = macos ]"
port=$(sum port); port=${port:-4179}
note "summary: mode=$(sum mode) service=$(sum service) ready=$(sum ready) claude_installed=$(sum claude_installed) projects=$(sum projects) port=$port"
check "no GNU-only tool missed (no 'command not found' or 'illegal option')" sh -c "! grep -nEi 'command not found|illegal option|invalid option|unrecognized option' '$out/line.log' '$out/weevils-install.log'"
check "the installer opened the app in this computer's browser" grep -q "http://127.0.0.1:$port" "$work/opened.txt"

say "the background service"
check "weevilsd answers on 127.0.0.1:$port within a minute" wait_up 120
"$svc" status >"$out/service-status.txt" 2>&1; src=$?
sed 's/^/  | /' "$out/service-status.txt"
check "weevils-service status: running, nothing else said" sh -c "[ $src = 0 ] && grep -q 'weevilsd: running' '$out/service-status.txt' && ! grep -qiE 'error|fail|not running|stopped|crash' '$out/service-status.txt'"
note "weevils-service mode: $("$svc" mode 2>&1)"
srv=$(pgrep -f 'server/index.ts' | head -1)
srv_cmd=$(ps -o command= -p "${srv:-0}" 2>/dev/null)
note "server: ${srv_cmd:-not found}"
srv_node=$(printf '%s' "$srv_cmd" | tr ' ' '\n' | grep -m1 '/node$')
srv_real=$(/usr/bin/python3 -c 'import os,sys;print(os.path.realpath(sys.argv[1]))' "${srv_node:-/nonexistent}" 2>/dev/null)
note "its node: $srv_node → $srv_real"
check "weevils runs on its own Node.js (the one it brought), not the runner's" sh -c "case '$srv_real' in '$HOME/.local/share/weevils/node/'*) exit 0 ;; *) exit 1 ;; esac"

say "weevils' service, traced process by process (Seatbelt)"
# The per-process witness (test/macos/seatbelt-watch.mjs): in this CI copy only, the service's launchd agent is given
# again with its command under sandbox-exec and a profile that allows everything but reports each read under the
# protected places; every process the service starts inherits it. Its first process starts, as its own child, the
# planted reads: a file made before any watch, read every 20 s (wvci-aged-s-<n>), then becomes the service (exec).
# The service started by the line ran untraced until here (eslogger's watch covers that span, and the line itself:
# Homebrew sandboxes its own steps, and a sandbox inside this one fails on the Intel runner).
sb_prof=$work/watch.sb sb_plant=$work/plant.sh sb_label=com.github.sc4rville.weevilsd
sb_plist=$HOME/Library/LaunchAgents/$sb_label.plist
# shellcheck disable=SC2046 # one path per word: the system's setuid programs have no spaces
"$test_node" test/macos/seatbelt-watch.mjs profile "$HOME" $(find /bin /sbin /usr/bin /usr/sbin /usr/libexec -perm -4000 -type f 2>/dev/null) >"$sb_prof"
cp "$sb_prof" "$out/seatbelt-profile.sb"
cat >"$sb_plant" <<PLANT
#!/bin/sh
# Inside the sandbox, as the service's first process: one planted reader only (a restart of the service finds it), then
# the service itself in its place.
if ! kill -0 "\$(cat '$work/plant.pid' 2>/dev/null)" 2>/dev/null; then
  (n=\$(cat '$work/plant.n' 2>/dev/null || echo 0)
   while [ ! -e '$work/plant.stop' ] && [ "\$n" -lt 400 ]; do n=\$((n + 1)); cat "$canary_dir/wvci-aged-s-\$n.heic" >/dev/null; echo "\$n" >'$work/plant.n'; sleep 20; done) &
  echo \$! >'$work/plant.pid'
fi
exec "\$@"
PLANT
chmod 755 "$sb_plant"
sb_wrapped=0
if [ -f "$sb_plist" ] && pb=/usr/libexec/PlistBuddy && [ "$("$pb" -c 'Print :ProgramArguments:0' "$sb_plist" 2>/dev/null)" = "$HOME/.local/bin/weevilsd" ]; then
  cp "$sb_plist" "$work/weevilsd.plist.orig"
  "$pb" -c 'Delete :ProgramArguments' -c 'Add :ProgramArguments array' -c 'Add :ProgramArguments:0 string /usr/bin/sandbox-exec' \
    -c 'Add :ProgramArguments:1 string -f' -c "Add :ProgramArguments:2 string $sb_prof" -c 'Add :ProgramArguments:3 string /bin/sh' \
    -c "Add :ProgramArguments:4 string $sb_plant" -c "Add :ProgramArguments:5 string $HOME/.local/bin/weevilsd" "$sb_plist" &&
    launchctl bootout "gui/$uid/$sb_label" 2>/dev/null
  for _ in $(seq 1 30); do launchctl print "gui/$uid/$sb_label" >/dev/null 2>&1 || break; sleep 0.5; done
  launchctl bootstrap "gui/$uid" "$sb_plist" 2>&1 | sed 's/^/  | /'
  sb_t0=$(date +%s)
  wait_up 120 && sb_wrapped=1
fi
note "the service's command now: $(/usr/libexec/PlistBuddy -c 'Print :ProgramArguments' "$sb_plist" 2>/dev/null | tr -s ' \n' ' ' | sed "s|$HOME|~|g")"
check "weevils' service runs again under the per-process trace, and answers" [ "$sb_wrapped" = 1 ]
sb_first=0
for _ in $(seq 1 60); do grep -q 'wvci-aged-s-1\.heic' "$work/sandbox.ndjson" 2>/dev/null && { sb_first=1; break; }; sleep 1; done
note "the trace's first planted read (a child of the service): $([ "$sb_first" = 1 ] && echo "seen $(($(date +%s) - sb_t0)) s after the restart" || echo 'not seen yet, judged at the end')"

say "the onboarding's first screen"
link=$(cat "$(sum link_file)" 2>/dev/null || true)
chrome="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
note "Chrome: $([ -x "$chrome" ] && "$chrome" --version 2>/dev/null || echo missing); login link: $([ -n "$link" ] && echo found || echo missing)"
if [ -x "$chrome" ] && [ -n "$link" ]; then
  # The login link, the way the phone opens it (a headless browser is never signed in without it, on purpose), on an
  # iPhone-sized screen, once the app's text has settled.
  "$test_node" test/macos/screenshot.mjs "$chrome" "$link" "$out/onboarding.png" "$work/onboarding.txt" >"$work/shot.out" 2>&1
  mask <"$work/shot.out" | sed 's/^/  | /' | tail -12
  mask <"$work/onboarding.txt" >"$out/onboarding.txt" 2>/dev/null
  note "screen text: $(tr '\n' ' ' <"$out/onboarding.txt" | cut -c1-400)"
fi
check "a screenshot of the first screen was taken" sh -c "[ -s '$out/onboarding.png' ] && [ \$(stat -f %z '$out/onboarding.png') -gt 20000 ]"
check "the first screen is the onboarding, signed in (not the login, not an error)" sh -c "[ \$(wc -c <'$out/onboarding.txt') -gt 40 ] && ! grep -qiE 'access code|wrong code|something went wrong|cannot GET|error' '$out/onboarding.txt'"

check "no AI shown as connected before the person connects one (Connect Claude offered)" sh -c "grep -q 'Connect Claude' '$out/onboarding.txt' && ! grep -qiE '(claude|chatgpt|codex)( is)? connected|connected to (claude|chatgpt)|already connected' '$out/onboarding.txt'"

say "weevils left on its own for $minutes min (its first scans and imports)"
sleep $((minutes * 60))

say "nothing copied before consent"
data=$HOME/.local/share/weevils
check "no consent recorded (nobody answered the onboarding)" [ ! -e "$data/weevbook-consent.json" ]
check "the conversations are not in the weevbook nor in a vault" sh -c "! grep -rlsF '$marker' '$data/weevbook' '$data/vault.git' '$data/weevbook-sessions.jsonl' 2>/dev/null | grep -q ."
check "no vault set up" sh -c "[ ! -e '$HOME/.config/weevils/vault.key' ] && [ ! -e '$data/vault.git' ]"
copies=$(grep -rlsF "$marker" "$data" "$HOME/.config/weevils" "$HOME/weevils" 2>/dev/null | sed "s|$HOME|~|" || true)
note "where the conversations' text appears outside ~/.claude: ${copies:-nowhere}"

say "the service's logs, after the first minutes"
"$svc" status >"$work/status2.txt" 2>&1
check "weevilsd still running" grep -q 'weevilsd: running' "$work/status2.txt"
("$svc" logs >"$work/svc-logs.txt" 2>&1 &
 p=$!; sleep 3; kill "$p" 2>/dev/null; pkill -P "$p" 2>/dev/null) || true
mask <"$work/svc-logs.txt" >"$out/service-logs.txt"
mask <"$data/weevilsd.log" >"$out/weevilsd.log" 2>/dev/null || true
note "weevils-service logs: $(wc -l <"$out/service-logs.txt" | tr -d ' ') lines"
grep -nEi 'error|exception|failed|EACCES|EPERM|operation not permitted|uncaught|unhandled|TypeError|ReferenceError|fatal' "$out/weevilsd.log" | head -30 >"$work/log-errors.txt" || true
sed 's/^/  | /' "$work/log-errors.txt"
check "no call to Claude or ChatGPT before the person connected one (a sign-in was there to take)" sh -c "! grep -qE '^\[rapide\]' '$out/weevilsd.log'"
tmux -u -L weevils list-sessions 2>/dev/null | sed 's/^/  | tmux: /'
check "no agent session started before the person connected an AI (weevils' tmux is empty)" sh -c "! tmux -u -L weevils list-sessions -F '#{session_name}' 2>/dev/null | grep -q ."
check "weevils-service logs are clean (no error, exception or refused access)" sh -c "[ -s '$out/service-logs.txt' ] && [ ! -s '$work/log-errors.txt' ]"

say "the verdict on file access"
kill "$tcc_pid" "$canary_pid" 2>/dev/null || true
canaries=$(cat "$work/canaries" 2>/dev/null || echo "$canaries")
# eslogger may run behind: a last canary, waited for (90 s at most), so what is still in its queue is not cut off.
canary_read
drain=0
while [ "$drain" -lt 90 ] && ! grep -q "wvci-canary-$canaries\.heic" "$files" 2>/dev/null; do sleep 1; drain=$((drain + 1)); done
drained=1
grep -q "wvci-canary-$canaries\.heic" "$files" 2>/dev/null || drained=0
note "the last canary came through after $drain s$([ "$drained" = 1 ] || echo ' (it did not: what eslogger still held is cut off)')"
es_cpu=$(es_watch_cpu)
es_watch_stop "$es_dir"
cat "$es_dir"/eslogger-*.err >"$out/eslogger.err" 2>/dev/null || true
if [ "$canary" != 1 ]; then
  grep -q 'wvci-canary-[0-9]*\.heic' "$files" 2>/dev/null && canary=1
  check "the file watch sees a read in Pictures (eslogger)" [ "$canary" = 1 ]
  [ "$canary" = 1 ] || tail -5 "$out/eslogger.err" | sed 's/^/       /'
fi
canaries_seen=$(grep -o 'wvci-canary-[0-9]*\.heic' "$files" 2>/dev/null | sort -u | wc -l | tr -d ' ')
note "canary reads seen by the watch: $canaries_seen of $canaries (one every 20 s through the install)"
aged_h=$(cat "$work/aged-h" 2>/dev/null || echo 0)
aged_seen=$(grep -o 'wvci-aged-h-[0-9]*\.heic' "$files" 2>/dev/null | sort -u | wc -l | tr -d ' ')
note "reads of files made $((es_t0 - bait_t)) s or more before the watch, seen by it: $aged_seen of $aged_h (new files: $canaries_seen of $canaries)"
grep -vE 'wvci-(canary|aged)-' "$files" >"$work/files-weevils.ndjson" 2>/dev/null || true
cp "$work/tcc.ndjson" "$out/tcc.ndjson" 2>/dev/null || true
es '' >"$out/eslogger-stats.json"
es_total=$(es events) es_lost=$(es lost)
if [ -z "$es_total" ]; then es_said="eslogger's stream was not counted (no stats from the filter)"; es_lost=''
elif [ "$(es noSeq)" = "$es_total" ] && [ "$es_total" != 0 ]; then es_said="eslogger: $es_total events, losses unknown (no sequence numbers in its output)"; es_lost=''
else es_said="eslogger lost $es_lost events of $((es_total + es_lost)), $canaries_seen of $canaries canary reads seen, $aged_seen of $aged_h reads of files made before the watch (gaps in its sequence numbers; by type: $(es byType)); $(es kept) kept under the home folder; up to $(es maxLagS) s behind; eslogger used $es_cpu s of CPU, its readers $(es clients | "$test_node" -e 'console.log(Math.round(JSON.parse(require("fs").readFileSync(0, "utf8")).reduce((s, c) => s + (c.cpuS || 0), 0)))' 2>/dev/null) s"; fi
note "$es_said; $(grep -ci 'drop' "$out/eslogger.err" 2>/dev/null || echo 0) drop notices"
# Who sent the stream, and the losses put on the program whose event came right after each gap.
# shellcheck disable=SC2016 # JavaScript
es byExe | "$test_node" -e 'for (const [exe, e] of Object.entries(JSON.parse(require("fs").readFileSync(0, "utf8") || "{}"))) console.log(`  | ${String(e.events).padStart(8)} events, ${String(e.lostBefore).padStart(7)} lost before, ${exe}`)' 2>/dev/null
# shellcheck disable=SC2016 # JavaScript
es bigGaps | "$test_node" -e 'for (const g of JSON.parse(require("fs").readFileSync(0, "utf8") || "[]")) console.log(`  | gap of ${g.lost} before a ${g.type} by ${g.exe} at ${g.time}`)' 2>/dev/null
"$test_node" test/macos/file-watch.mjs "$work/files-weevils.ndjson" "$HOME" "$out/file-access.json" >"$out/file-access.txt" 2>&1
fw=$?
sed 's/^/  | /' "$out/file-access.txt" | head -70
fw_check="no read of Music, Downloads, Desktop, Documents, Pictures, Movies or private ~/Library, install included (Endpoint Security trace of the whole Mac)"
# What eslogger lost, or still held when it stopped (it runs behind under load), may hold a read: then a clean trace is
# a partial verdict, said so, not a plain pass.
if [ "$fw" = 0 ] && { [ "${es_lost:-x}" != 0 ] || [ "$drained" = 0 ]; }; then
  why=$( [ -n "$es_lost" ] && echo "eslogger lost $es_lost events" || echo 'its losses are unknown')
  [ "$drained" = 1 ] || why="$why, and was still $(es lastLagS) s behind when it stopped ($canaries_seen of $canaries canary reads seen)"
  partial "$fw_check: partial, $why"
else
  check "$fw_check" [ "$fw" = 0 ]
fi
"$test_node" test/macos/tcc-watch.mjs "$work/tcc.ndjson" >"$out/tcc.txt" 2>&1
tw=$?
tail -15 "$out/tcc.txt" | sed 's/^/  | /'
check "no permission request from weevils in tccd's log" [ "$tw" = 0 ]

say "the access-code page, and the Connect link"
if [ -x "$chrome" ]; then
  # Without the login link (a phone that lost it): the page that asks for the code, in a browser never signed in.
  "$test_node" test/macos/screenshot.mjs "$chrome" "http://127.0.0.1:$port/" "$out/access-code.png" "$work/access-code.txt" 2>&1 | mask | sed 's/^/  | /'
  mask <"$work/access-code.txt" >"$out/access-code.txt" 2>/dev/null
  note "access-code page: $(tr '\n' ' ' <"$out/access-code.txt" | cut -c1-300)"
  check "the access-code page says what to do (the login link, or the access code), no error" sh -c "grep -qi 'login link' '$out/access-code.txt' && grep -qi 'access code' '$out/access-code.txt' && ! grep -qiE 'error|something went wrong|cannot GET' '$out/access-code.txt'"
  # Last, since it gives weevils the right to use Claude: the person taps « Connect Claude » on the first screen.
  "$test_node" test/macos/screenshot.mjs "$chrome" "$link" "$work/again.png" "$work/again.txt" --click "Connect Claude" "$out/connect-claude.png" "$work/connect.txt" --wait-past "Connecting" 2>&1 | mask | sed 's/^/  | /'
  mask <"$work/connect.txt" >"$out/connect-claude.txt" 2>/dev/null
  note "after the tap: $(tr '\n' ' ' <"$out/connect-claude.txt" | cut -c1-400)"
  check "the Connect Claude link moves on to Claude's sign-in (a page to open, or connected), no error" sh -c "tr '\n' ' ' <'$out/connect-claude.txt' | grep -qiE 'sign in to claude|claude[[:space:]]+connected' && ! grep -qiE 'error|something went wrong|failed' '$out/connect-claude.txt'"
fi

say "the verdict of the per-process witness (weevils' service, Seatbelt)"
# Last planted read: stop the reader, give the log a few seconds, then everything the stream and the log store hold.
touch "$work/plant.stop"
planted=$(cat "$work/plant.n" 2>/dev/null || echo 0)
sleep 5
kill "$sb_log_pid" 2>/dev/null || true
# shellcheck disable=SC2024 # the file is the user's own
sudo -n log show --style ndjson --start "$sb_start" --predicate 'subsystem == "com.apple.sandbox.reporting" AND eventMessage CONTAINS " allow file-read"' >"$work/sandbox-show.ndjson" 2>/dev/null || true
grep -h ' allow file-read' "$work/sandbox.ndjson" "$work/sandbox-show.ndjson" 2>/dev/null >"$out/sandbox-reads.ndjson" || true
WVCI_PLANTED=$planted "$test_node" test/macos/seatbelt-watch.mjs verdict "$HOME" "$out/seatbelt-access.json" "$work/sandbox.ndjson" "$work/sandbox-show.ndjson" >"$out/seatbelt-access.txt" 2>&1
sw=$?
sed 's/^/  | /' "$out/seatbelt-access.txt" | head -50
sb_said="the service traced for $(($(date +%s) - ${sb_t0:-$(date +%s)})) s, $(sed -n 's/.*planted reads seen: \([0-9]* of [0-9]*\).*/\1/p' "$out/seatbelt-access.txt") planted reads seen"
sb_check="no read of Music, Downloads, Desktop, Documents, Pictures, Movies or private ~/Library by weevils' service (Seatbelt trace of its process tree, proven by its planted reads)"
if [ "$sw" = 3 ] || { [ "$sw" = 0 ] && [ "$sb_wrapped" != 1 ]; }; then
  partial "$sb_check: partial, the witness is not proven live ($sb_said)"
else
  check "$sb_check: $sb_said" [ "$sw" = 0 ]
fi

# An Apple Silicon Mac whose Terminal runs under Rosetta: the same line again, in an Intel shell. weevils must still
# install as the Mac really is (arm64), never the Intel Node.js nor Homebrew's Intel refusal.
if [ "$(uname -m)" = arm64 ] && /usr/bin/arch -x86_64 /usr/bin/true 2>/dev/null; then
  say "the line again, from a Terminal under Rosetta"
  env -i HOME="$HOME" USER="$user" LOGNAME="$user" SHELL=/bin/zsh TMPDIR="${TMPDIR:-/tmp}" LANG=en_US.UTF-8 TERM=xterm-256color PATH="$line_path" \
    /usr/bin/arch -x86_64 /bin/sh -c "uname -m; curl -fsSL '$base' | sh$opts" >"$work/rosetta.log" 2>&1
  rr=$?
  mask <"$work/rosetta.log" >"$out/rosetta-line.log"
  note "the shell said $(head -1 "$work/rosetta.log"); exit code $rr; summary arch=$(sum arch) status=$(sum status)"
  note "weevils' node: $(file -b "$HOME/.local/share/weevils/node/bin/node" 2>&1 | cut -c1-80)"
  check "under Rosetta, the line still installs for Apple Silicon (status=ok, arch=arm64, an arm64 Node.js)" sh -c "[ $rr = 0 ] && [ '$(sum status)' = ok ] && [ '$(sum arch)' = arm64 ] && file -b '$HOME/.local/share/weevils/node/bin/node' | grep -q arm64"
  check "and weevils answers again" wait_up 120
elif [ "$(uname -m)" = arm64 ]; then
  note "Rosetta is not installed on this runner: the Rosetta case is not checked"
fi

# The lifecycle checks (updates, reinstall, uninstall: test/lifecycle/, the « Mac & Linux hardening » work) run here when
# they exist, so they get this same clean Mac without touching the workflow.
if [ -f test/lifecycle/after-install.sh ]; then
  say "the lifecycle checks (test/lifecycle/after-install.sh)"
  WVCI_OUT="$out" WVCI_NODE="$test_node" /bin/bash test/lifecycle/after-install.sh 2>&1 | mask | tee "$out/lifecycle.txt" | sed 's/^/  | /'
  lc=${PIPESTATUS[0]}
  check "the lifecycle checks pass" [ "$lc" = 0 ]
fi

# Last, on disposable CI runners only. Keep the public installer checks independent. Give
# launchd the real runner home with an empty install and an isolated Git remote for the join.
if [ "${GITHUB_ACTIONS:-}" = true ] && [ "${RUNNER_ENVIRONMENT:-}" = github-hosted ] && [ "${WVCI_SOURCE:-commit}" = commit ]; then
  say "a fresh computer joins the vault from one line"
  fleet_install() (
    set -e
    "$svc" stop >/dev/null 2>&1 || true
    local fixture_node="$HOME/.local/share/weevils/node/bin/node"
    "$fixture_node" test/fleet/join.mjs init "$work/fleet"
    # Keep the fixture node outside the PATH on which the installer looks for dependencies.
    cp "$fixture_node" "$work/fixture-node"
    for old in "$HOME/weevils" "$HOME/.config/weevils" "$HOME/.local/share/weevils"; do
      if [ -e "$old" ]; then mv "$old" "$work/previous-$RANDOM"; fi
    done
    PATH="$line_path" /bin/bash test/fleet/paste.sh "$work/fleet" "$work/fixture-node"
  )
  fleet_install >"$work/join.log" 2>&1
  join_rc=$?
  mask <"$work/join.log" >"$out/join.log"
  tail -12 "$out/join.log"
  check "one line installs tools, clones a project, follows and takes over the phone route" [ "$join_rc" = 0 ]
fi

[ -z "${get_pid:-}" ] || kill "$get_pid" 2>/dev/null || true
{
  echo "## weevils on a clean Mac: $(sw_vers -productVersion) $(uname -m)"
  echo
  echo "The public line (\`curl -fsSL … | sh$opts\`), $( [ "${WVCI_SOURCE:-}" = release ] && echo 'released code' || echo "commit $(git rev-parse --short HEAD)"), installed in ${took}s; then ${minutes} min on its own."
  echo
  echo '| result | check |'
  echo '|---|---|'
  printf '%s\n' "$results" | sed '/^$/d'
  echo
  echo "File watch: weevils' service, per process (Seatbelt): ${sb_said:-not run}. The whole Mac (eslogger, partial: macOS drops its events): ${es_said:-eslogger was not counted}."
  echo
  echo "Not provable here: real permission popups (TCC is bypassed on runners: SIP off, broad grants), Gatekeeper and quarantine of a file downloaded by a browser, Homebrew missing (runners have it), the sudo password prompt, a person's own login to Claude."
} >"$out/summary.md"
[ -z "${GITHUB_STEP_SUMMARY:-}" ] || cat "$out/summary.md" >>"$GITHUB_STEP_SUMMARY"
rm -rf "$work"

echo
if [ "$fails" = 0 ]; then echo "PASS ($passes checks$([ "$partials" = 0 ] || echo ", $partials partial"))"; else echo "FAIL ($fails of $((passes + fails)) checks)$failed"; exit 1; fi
