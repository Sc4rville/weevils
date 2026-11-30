#!/usr/bin/env bash
# The Mac branches of get/bootstrap.sh, run on Linux. The script the setup page serves for "My computer" runs the way
# a Mac runs it (curl … | bash) inside the official bash:3.2 image, macOS's bash, on a fake Mac made of stand-ins
# first in the PATH: uname says Darwin, sudo wants a password, the Command Line Tools and Homebrew are missing, and
# brew, launchctl, cloudflared and the installer are doubles that write down what they are asked. Tools that macOS
# does not have, or flags only GNU knows, stop the run. A real get/server.mjs follows it, like the page would.
#   get/test-macos.sh                  PASS/FAIL per check, exit 1 when one fails
#   WVTEST_HOST=1 get/test-macos.sh    no Docker: same doubles under this machine's bash (not 3.2)
#   WVTEST_KEEP=1                      keep the work folder (printed) to read the logs
#   GET_INSTALLER=<path/install.sh>    the installer whose step titles the service reads (default: this clone's)
# The command is the one the page shows (curl …/install.sh | bash -s <setup id>): the shared script, its settings read
# from the service, and the code checked against the release key it pins. The bundle is signed here with a throwaway
# key the service pins instead (GET_RELEASE_KEY): the real one never leaves its machine.
# The first run builds a small image from bash:3.2 (adds curl, nodejs and ssh-keygen with apk: needs the network once).
# Not checked here, only on a real Mac (get/e2e-mac.mjs): Homebrew, launchd, sudo, LibreSSL, BSD tools themselves.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d /tmp/wvget-mac.XXXXXX)
image=weevils-get-mactest:2 code=SECRET-CODE-123 turl=https://fake-mac-link.trycloudflare.com
pass=0 failed=0 srv=''
cleanup() {
  [ -z "$srv" ] || kill "$srv" 2>/dev/null || true
  # The tunnel doubles left running: this machine's processes only without Docker (a container takes its own away).
  [ "$docker" = 1 ] || cat "$work"/*/state/pids 2>/dev/null | xargs -r kill 2>/dev/null || true
  if [ -n "${WVTEST_KEEP:-}" ]; then echo "kept: $work"; else rm -rf "$work"; fi
}
docker=0
trap cleanup EXIT

# ---------------------------------------------------------------- where it runs: bash 3.2 in Docker, else this bash
if [ -z "${WVTEST_HOST:-}" ] && docker image inspect bash:3.2 >/dev/null 2>&1; then
  # The image plus the two real tools the script needs that Alpine lacks (curl, node), and bash where a Mac has it.
  docker image inspect "$image" >/dev/null 2>&1 || printf 'FROM bash:3.2\nRUN apk add --no-cache curl nodejs openssh-keygen && ln -sf /usr/local/bin/bash /bin/bash\n' | docker build -q -t "$image" - >/dev/null 2>&1 || true
  ! docker image inspect "$image" >/dev/null 2>&1 || docker=1
fi
if [ "$docker" = 1 ]; then echo "running in Docker: $(docker run --rm "$image" bash --version | head -1)"
else echo "running under this machine's bash ($BASH_VERSION): bash 3.2 itself is NOT checked"; fi
# Without Docker, the fake Mac uses this machine's tools, all but cloudflared: a Mac without Homebrew has none, and the
# doubles must never start a real tunnel (to a port of this machine).
real=$PATH
if [ "$docker" = 0 ]; then
  real=$work/host
  node -e 'const fs = require("node:fs"), path = require("node:path"), out = process.argv[1]
    fs.mkdirSync(out)
    for (const d of process.env.PATH.split(":")) {
      let names = []
      try { names = fs.readdirSync(d) } catch {}
      for (const n of names) if (n !== "cloudflared") try { fs.symlinkSync(path.join(d, n), path.join(out, n)) } catch {}
    }' "$real"
fi

# ---------------------------------------------------------------- the service, and the page's side of a setup
port=$(node -e 'const s = require("node:net").createServer().listen(0, "127.0.0.1", () => { console.log(s.address().port); s.close() })')
base=http://127.0.0.1:$port
echo 'FAKE BUNDLE' >"$work/fake.bundle"
# Signed like a release (get/refresh-bundle.sh: ssh-keygen -Y sign, namespace weevils-release), with a key of the test.
ssh-keygen -q -t ed25519 -N '' -C weevils-test -f "$work/release"
ssh-keygen -q -Y sign -n weevils-release -f "$work/release" "$work/fake.bundle"
printf '%s  weevils.bundle\n' "$(sha256sum "$work/fake.bundle" | cut -d' ' -f1)" >"$work/fake.bundle.sha256"
GET_PORT=$port GET_BASE=$base GET_PREVIEW_KEY=testkey GET_TRUST_PROXY=1 GET_BUNDLE=$work/fake.bundle GET_RELEASE_KEY=$work/release.pub node "$here/server.mjs" >"$work/server.log" 2>&1 &
srv=$!
for _ in $(seq 1 50); do curl -fsS -o /dev/null "$base/health" 2>/dev/null && break; sleep 0.2; done
cat >"$work/page.mjs" <<'EOF'
// What the page does: a key pair and a job (new), then the job's state with the sealed link opened (status).
import crypto from 'node:crypto'
import fs from 'node:fs'
const [cmd, base, file] = process.argv.slice(2)
// Each page from an address of its own: the service allows 12 new setups an hour per address, fewer than the scenarios.
const from = `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`
const api = async (p, body) => (await fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json', 'x-get-key': 'testkey', 'x-forwarded-for': from }, body: JSON.stringify(body) })).json()
if (cmd === 'new') {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 })
  const j = await api('/api/job', { kind: 'pc', lang: 'en', pub: publicKey.export({ type: 'spki', format: 'der' }).toString('base64') })
  // The person's pick on the page: « from anywhere » unless the scenario picks nothing (PICK=none).
  if (process.env.PICK !== 'none') await api('/api/reach', { sid: j.sid, view: j.view, link: process.env.PICK || 'anywhere' })
  fs.writeFileSync(file, JSON.stringify({ ...j, key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }))
  console.log(j.command)
} else {
  const j = JSON.parse(fs.readFileSync(file, 'utf8'))
  const s = await api('/api/status', { sid: j.sid, view: j.view })
  let link = ''
  try { link = crypto.privateDecrypt({ key: j.key, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(s.result.sealed, 'base64')).toString() } catch {}
  console.log(`state=${s.state}\nsteps=${(s.steps || []).join(',')}\nerror=${s.error || ''}\nurl=${s.result?.url || ''}\nmode=${s.result?.mode || ''}\nlink=${link}`)
}
EOF

# ---------------------------------------------------------------- the fake Mac: one folder of doubles per scenario
stub() { cat >"$1"; chmod 755 "$1"; }
fake_mac() { # fake_mac <folder>
  local w=$1 name
  mkdir -p "$w/bin" "$w/usrbin" "$w/brew" "$w/state" "$w/Mac&home"
  : >"$w/state/calls"; : >"$w/state/gnu"; : >"$w/state/curl"
  stub "$w/bin/uname" <<'EOF'
#!/bin/sh
case "${1:-}" in -m) echo arm64 ;; -r) echo 24.1.0 ;; *) echo Darwin ;; esac
EOF
  printf '#!/bin/sh\necho 15.1\n' | stub "$w/bin/sw_vers"
  # Sealing the link: Node as it is, and no openssl that knows OAEP with SHA-256; in one scenario, neither works.
  printf '#!/bin/sh\n[ "$SCENARIO" != bare ] || exit 1\nPATH=$WVT_REAL exec node "$@"\n' | stub "$w/bin/node"
  printf '#!/bin/sh\necho "openssl $1" >>"$WVT/state/calls"\nexit 1\n' | stub "$w/bin/openssl"
  printf '#!/bin/sh\nexit 44\n' | stub "$w/bin/security"
  # The developer folder: state/devdir when set (an Xcode app: there with state/xcode, its license waiting with
  # state/xcode-license), else the Command Line Tools when installed (state/clt). xcrun refuses as a Mac does.
  stub "$w/bin/xcode-select" <<'EOF'
#!/bin/sh
[ "$1" = -p ] || exit 1
if [ -s "$WVT/state/devdir" ]; then cat "$WVT/state/devdir"
elif [ -e "$WVT/state/clt" ]; then echo /Library/Developer/CommandLineTools
else exit 2; fi
EOF
  stub "$w/bin/xcrun" <<'EOF'
#!/bin/sh
dev=$(xcode-select -p) || { echo "xcrun $* without a developer folder (a dialog on a real Mac)" >>"$WVT/state/gnu"; exit 1; }
invalid() { echo "xcrun: error: invalid active developer path ($dev), missing xcrun at: $dev/usr/bin/xcrun" >&2; exit 1; }
case "$dev" in
  /Library/Developer/CommandLineTools) [ -e "$WVT/state/clt" ] || invalid ;;
  *)
    [ -e "$WVT/state/xcode" ] || invalid
    [ ! -e "$WVT/state/xcode-license" ] || { echo "You have not agreed to the Xcode license agreements. Please run 'sudo xcodebuild -license' from within a Terminal window to review and agree to the Xcode and Apple SDKs license." >&2; exit 69; } ;;
esac
case "$1" in --find) echo "/usr/bin/$2" ;; git) echo 'git version 2.39.5 (Apple Git-154)' ;; *) exit 1 ;; esac
EOF
  stub "$w/bin/softwareupdate" <<'EOF'
#!/bin/sh
[ "$1" = -l ] || exit 1
echo "Software Update Tool"
[ ! -e "$WVT/state/clt" ] && [ -e "$WVT/state/ph" ] && [ "$SCENARIO" != xcode-refused ] || { echo "No new software available."; exit 0; }
printf '* Label: Command Line Tools for Xcode-16.2\n\tTitle: Command Line Tools for Xcode, Version: 16.2, Size: 751747KiB, Recommended: YES,\n'
EOF
  # macOS 15's OpenSSH (ssh-keygen -Y checks the code's signature), and its shasum.
  printf '#!/bin/sh\n[ "$1" = -V ] && { echo "OpenSSH_9.8p1, LibreSSL 3.3.6" >&2; exit 0; }\nexit 255\n' | stub "$w/bin/ssh"
  printf '#!/bin/sh\n[ "$1 $2" = "-a 256" ] || exit 1\nshift 2\nPATH=$WVT_REAL exec sha256sum "$@"\n' | stub "$w/bin/shasum"
  # open: a Terminal window on the Mac's screen runs the file it is given (kept as state/terminal.command); none
  # over SSH without a session on the screen (nopassword, xcode-notty).
  stub "$w/bin/open" <<'EOF2'
#!/bin/sh
echo "open $*" >>"$WVT/state/calls"
case $SCENARIO in nopassword | xcode-notty) exit 1 ;; esac
[ "$1" = -a ] && [ "$2" = Terminal ] && [ -x "$3" ] || exit 1
cp "$3" "$WVT/state/terminal.command"
EOF2
  printf '#!/bin/sh\necho "pkill $*" >>"$WVT/state/calls"\nexit 1\n' | stub "$w/bin/pkill"
  printf '#!/bin/sh\necho "[QR of $5]"\n' | stub "$w/bin/qrencode"
  printf '#!/bin/sh\n[ "$SCENARIO" = root ] && [ "${1:-}" = -u ] && { echo 0; exit 0; }\nPATH=$WVT_REAL exec id "$@"\n' | stub "$w/bin/id"
  # BSD wc pads its count with spaces.
  printf '#!/bin/sh\nPATH=$WVT_REAL wc "$@" | sed "s/^/       /"\n' | stub "$w/bin/wc"
  # sudo: no right until the password was typed (sudo -v in a terminal), then valid without one.
  stub "$w/bin/sudo" <<'EOF'
#!/bin/sh
case "$*" in
  '-n true' | '-n -v') [ -e "$WVT/state/sudo" ] ;;
  '-n xcodebuild -license accept')
    [ -e "$WVT/state/sudo" ] || exit 1
    echo "xcodebuild -license accept" >>"$WVT/state/calls"
    [ -e "$WVT/state/xcode" ] || exit 1
    [ "$SCENARIO" = xcode-refused ] || rm -f "$WVT/state/xcode-license" ;;
  '-n xcode-select --switch /Library/Developer/CommandLineTools')
    [ -e "$WVT/state/sudo" ] || exit 1
    echo "xcode-select --switch /Library/Developer/CommandLineTools" >>"$WVT/state/calls"
    [ -e "$WVT/state/clt" ] && rm -f "$WVT/state/devdir" ;;
  '-n touch /tmp/.com.apple.dt.CommandLineTools.installondemand.in-progress') [ -e "$WVT/state/sudo" ] && : >"$WVT/state/ph" ;;
  '-n rm -f /tmp/.com.apple.dt.CommandLineTools.installondemand.in-progress') rm -f "$WVT/state/ph" ;;
  '-n softwareupdate -i Command Line Tools for Xcode-16.2')
    [ -e "$WVT/state/sudo" ] || exit 1
    echo "softwareupdate -i Command Line Tools for Xcode-16.2" >>"$WVT/state/calls"
    : >"$WVT/state/clt" ;;
  -v) echo "sudo -v" >>"$WVT/state/calls"; : >"$WVT/state/sudo" ;;
  -k) rm -f "$WVT/state/sudo" ;;
  *) echo "sudo $*" >>"$WVT/state/gnu"; exit 99 ;;
esac
EOF
  # Not on a Mac at all, then flags that only GNU tools take.
  for name in systemctl loginctl useradd runuser apt-get timeout setsid sha256sum getent nproc; do
    printf '#!/bin/sh\necho "%s $* (not on a Mac)" >>"$WVT/state/gnu"\nexit 127\n' "$name" | stub "$w/bin/$name"
  done
  while IFS='|' read -r name pat; do
    printf '#!/bin/sh\ncase " $* " in %s) echo "%s $* (GNU only)" >>"$WVT/state/gnu"; exit 99 ;; esac\nPATH=$WVT_REAL exec %s "$@"\n' "$pat" "$name" "$name" | stub "$w/bin/$name"
  done <<'EOF'
tail|*" --pid"*
sed|*" -i "[!\ ]*
base64|*" -w"*|*" -d "*
date|*" -d"*|*"%N"*
readlink|*" -f"*
stat|*" -c"*
grep|*" -P"*
EOF
  # /usr/bin/git: Apple's stub until the Command Line Tools are there, then just enough git for the bootstrap.
  stub "$w/usrbin/git" <<'EOF'
#!/bin/sh
xcode-select -p >/dev/null || { echo "git $* before the Command Line Tools (a dialog on a real Mac)" >>"$WVT/state/gnu"; exit 1; }
err=$(xcrun --find git 2>&1 >/dev/null) || { echo "$err" >&2; exit 69; }
echo "git $*" >>"$WVT/state/calls"
case "$1" in
  --version) echo 'git version 2.39.5 (Apple Git-154)' ;;
  clone)
    [ "$SCENARIO" != clonefail ] || { mkdir -p "$6/.git"; echo 'fatal: write error: No space left on device' >&2; exit 128; }
    [ "$(cat "$5")" = 'FAKE BUNDLE' ] && mkdir -p "$6/.git" && cp "$WVT/installer" "$6/install.sh" ;;
  -C) case "$3" in
    remote) [ "$3 $4 $5" = 'remote set-url origin' ] ;;
    log) echo 'weevils abc1234' ;;
    *) exit 1 ;;
  esac ;;
  *) exit 1 ;;
esac
EOF
  # curl: Homebrew's installer and the tunnel are doubles, the rest is the real curl toward the local service.
  stub "$w/bin/curl" <<'EOF'
#!/bin/sh
echo "curl $*" >>"$WVT/state/curl"
out='' prev=''
for a in "$@"; do [ "$prev" = -o ] && out=$a; prev=$a; done
for a in "$@"; do
  case "$a" in
    https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh) cp "$WVT/homebrew-installer" "$out"; exit 0 ;;
    https://*.trycloudflare.com/*) exit 0 ;;
    https://*) echo "curl $a (unexpected download)" >>"$WVT/state/gnu"; exit 22 ;;
  esac
done
# The code changed on its way (the "tampered" scenario): one byte more than what was signed.
case "$*" in *weevils.bundle\?sid=*) [ "$SCENARIO" = tampered ] && { PATH=$WVT_REAL curl "$@" || exit; echo x >>"$out"; exit 0; } ;; esac
PATH=$WVT_REAL exec curl "$@"
EOF
  # Homebrew's installer: needs sudo already unlocked and no question, brings brew and the Command Line Tools.
  stub "$w/homebrew-installer" <<'EOF'
[ "${NONINTERACTIVE:-}" = 1 ] && sudo -n true || { echo "Need sudo access on macOS"; exit 1; }
mkdir -p "$WVT_BREW/bin" && cp "$WVT/brew-double" "$WVT_BREW/bin/brew" && : >"$WVT/state/clt"
echo "homebrew installed" >>"$WVT/state/calls"
EOF
  stub "$w/brew-double" <<'EOF'
#!/bin/sh
echo "brew $* [NONINTERACTIVE=${NONINTERACTIVE:-}]" >>"$WVT/state/calls"
case "$*" in
  shellenv) echo "export HOMEBREW_PREFIX=\"$WVT_BREW\"; export PATH=\"$WVT_BREW/bin:\${PATH}\";" ;;
  'install cloudflared') cp "$WVT/cloudflared-double" "$WVT_BREW/bin/cloudflared" ;;
  *) exit 1 ;;
esac
EOF
  stub "$w/cloudflared-double" <<EOF
#!/bin/sh
echo "cloudflared \$*" >>"\$WVT/state/calls"
echo \$\$ >>"\$WVT/state/pids"
echo "2026-11-13T22:00:00Z INF |  $turl  |"
exec sleep 300
EOF
  # launchd: a session on the screen (gui/<uid>) unless the scenario has none; bootstrap starts what the file says.
  stub "$w/bin/launchctl" <<'EOF'
#!/bin/sh
echo "launchctl $1 $2" >>"$WVT/state/calls"
unx() { sed -e 's/&lt;/</g' -e 's/&gt;/>/g' -e 's/&amp;/\&/g'; }
case "$1" in
  print) case "$2" in gui/*/*) [ -e "$WVT/state/loaded" ] ;; *) [ "$SCENARIO" != bare ] ;; esac ;;
  bootout) rm -f "$WVT/state/loaded" ;;
  enable) ;;
  bootstrap)
    out=$(sed -n 's:.*<key>StandardOutPath</key><string>\(.*\)</string>.*:\1:p' "$3" | unx)
    sed -n '/<array>/,/<\/array>/s:.*<string>\(.*\)</string>.*:\1:p' "$3" | unx >"$WVT/state/args"
    set --
    while IFS= read -r a; do set -- "$@" "$a"; done <"$WVT/state/args"
    : >"$WVT/state/loaded"
    "$@" >>"$out" 2>&1 &
    ;;
  *) exit 1 ;;
esac
EOF
  # ./install.sh --agent: the log a real install writes (titles as " title ", details, the summary block last).
  stub "$w/installer" <<EOF
#!/usr/bin/env bash
set -eu
echo "install.sh \$* [GIT_TERMINAL_PROMPT=\${GIT_TERMINAL_PROMPT:-}]" >>"\$WVT/state/calls"
url='' prev=''
for a in "\$@"; do [ "\$prev" != --url ] || url=\$a; prev=\$a; done
step() { printf '\n %s \n' "\$1"; sleep 0.4; }
step 'checking the system'; echo '  · run by an AI agent'; echo '  ✓ git, curl, tmux 3.5a, jq, python3'
step 'getting weevils'; echo "  ✓ \$PWD (abc1234 2026-11-13)"
step 'your settings'; echo '  · name: Test'
step 'dependencies and app build'
step 'weevilsd service'
printf '\n waiting for weevilsd \n'
if [ -n "\$url" ]; then mode=public; else mode=local url=http://localhost:4179; fi
# The login link goes to a file of the user's alone, never to this log (~/weevils-install.log).
f=\$HOME/.local/share/weevils/login-link
mkdir -p "\${f%/*}" && (umask 077 && printf '%s/#k=%s\n' "\$url" '$code' >"\$f")
printf '\n  ★ weevils is ready\n  link : %s\n\n--- weevils summary ---\nstatus=ok\nurl=%s\nlink_file=%s\nmode=%s\nport=4179\nready=no\nos=macos\narch=arm64\nlang=en\nagent=\n--- end ---\n' "\$f" "\$url" "\$f" "\$mode"
EOF
}

# run <scenario> <tty|notty>: a new setup, then its command in the fake Mac. Sets $w, $rc, $st (the page's view).
run() {
  w=$work/$1 rc=0
  fake_mac "$w"
  # A Mac that already has Homebrew and the Command Line Tools.
  case $1 in bare | tampered | clonefail | private | legacy) mkdir -p "$w/brew/bin" && cp "$w/brew-double" "$w/brew/bin/brew" && : >"$w/state/clt" ;; esac
  # An Xcode app as the developer folder: its license never accepted (xcode…), or gone (xcode-stale…, the Command Line
  # Tools there or not). Homebrew missing too (xcode, xcode-stale-fresh), or already there (the others).
  case $1 in xcode* | agent-xcode) echo /Applications/Xcode.app/Contents/Developer >"$w/state/devdir" ;; esac
  case $1 in xcode | xcode-rerun | xcode-notty | xcode-refused | agent-xcode) : >"$w/state/xcode" && : >"$w/state/xcode-license" ;; esac
  case $1 in xcode-rerun | xcode-notty | xcode-refused | xcode-stale) mkdir -p "$w/brew/bin" && cp "$w/brew-double" "$w/brew/bin/brew" ;; esac
  case $1 in xcode-stale) : >"$w/state/clt" ;; esac
  local cmd
  # The command the page shows, as it is.
  local pick=anywhere; [ "$1" != private ] || pick=none
  cmd=$(PICK=$pick node "$work/page.mjs" new "$base" "$w/job.json")
  printf '%s\n' "$cmd" >"$w/command"
  [ -z "${LINE_EDIT:-}" ] || cmd=$(printf '%s' "$cmd" | sed "$LINE_EDIT")
  # An agent asked to run it (Claude Code: CLAUDECODE=1 in its shell), with no terminal.
  agent=''; case $1 in agent*) agent=1 ;; esac
  in_mac "$2" "$cmd" "$1" >"$w/out" 2>&1 </dev/null || rc=$?
  st=$(node "$work/page.mjs" status "$base" "$w/job.json")
}
# in_mac <tty|notty> <command> <scenario>: the command in the fake Mac $w (Docker: bash 3.2), as the person or $agent.
in_mac() {
  local cmd=$2
  if [ "$docker" = 1 ]; then
    local t=-t; [ "$1" = tty ] || t=-i
    # The container's users plus this one: ssh-keygen (the signature check) refuses a uid without a passwd entry.
    [ -f "$work/passwd" ] || { docker run --rm "$image" cat /etc/passwd; printf 'mac:x:%s:%s:mac:/tmp:/bin/bash\n' "$(id -u)" "$(id -g)"; } >"$work/passwd"
    docker run --rm "$t" --network host --user "$(id -u):$(id -g)" -v "$work/passwd:/etc/passwd:ro" -v "$work:$work" -v "$w/usrbin/git:/usr/bin/git:ro" -v "$w/brew:/opt/homebrew" \
      -e WVT="$w" -e WVT_REAL=/usr/local/bin:/usr/bin:/bin -e WVT_BREW=/opt/homebrew -e SCENARIO="$3" -e HOME="$w/Mac&home" -e PATH="$w/bin:/usr/local/bin:/usr/bin:/bin" \
      ${agent:+-e CLAUDECODE=1} "$image" bash -c "$cmd"
  else
    # A terminal of its own (script) or none at all (setsid), like the two Docker runs. Their real paths: the fake
    # Mac's PATH has no setsid.
    local wrap=("$(command -v setsid)" -w bash -c "$cmd"); [ "$1" != tty ] || wrap=("$(command -v script)" -qec "$cmd" /dev/null)
    env WVT="$w" WVT_REAL="$real" WVT_BREW="$w/brew" SCENARIO="$3" HOME="$w/Mac&home" PATH="$w/bin:$w/usrbin:$w/brew/bin:$real" ${agent:+CLAUDECODE=1} "${wrap[@]}"
  fi
}
val() { printf '%s\n' "$st" | sed -n "s/^$1=//p"; }
at() { grep -n -m1 -e "$1" "$w/state/calls" | cut -d: -f1 || true; }
ok() { pass=$((pass + 1)); echo "PASS  $1"; }
ko() { failed=$((failed + 1)); echo "FAIL  $1"; shift; printf '      %s\n' "$@"; }
check() { if eval "$2"; then ok "$1"; else ko "$1" "$2"; fi; }
is() { if [ "$2" = "$3" ]; then ok "$1"; else ko "$1" "expected: $3" "got:      $2"; fi; }
before() { # before <name> <pattern> <pattern>: both in the doubles' journal, in that order
  local a b; a=$(at "$2"); b=$(at "$3")
  if [ -n "$a" ] && [ -n "$b" ] && [ "$a" -lt "$b" ]; then ok "$1"; else ko "$1" "$2 (line ${a:-none}) then $3 (line ${b:-none})"; fi
}

# ---------------------------------------------------------------- 1. a new Mac, the person at its terminal
echo "— a Mac without Homebrew or the Command Line Tools, in a terminal"
run fresh tty
plist="$w/Mac&home/Library/LaunchAgents/com.github.sc4rville.weevils-link.plist"
check 'the command is the one the page shows: the shared script and its pairing code, named' "grep -qx 'curl -fsSL $base/install.sh | bash -s -- --pairing-code [a-z2-9]\\{10\\}' '$w/command'"
is 'the script ends well' "$rc" 0
is 'the page sees it done' "$(val state)" 'done'
is 'steps in order: start, each installer title once, the link, done' "$(val steps)" start,s_system,s_source,s_config,s_build,s_service,waiting,tunnel,done
is 'the sealed link opens with the key of the page (Node, RSA-OAEP SHA-256)' "$(val link)" "$turl/#k=$code"
is 'the address is the public one of the tunnel' "$(val url) $(val mode)" "$turl public"
before 'the password is asked once, before Homebrew' '^sudo -v' '^homebrew installed'
before 'Homebrew (and the Command Line Tools) before git clones' '^homebrew installed' '^git clone -q -b main'
check 'the code was checked against the pinned key (ssh-keygen -Y verify), not only its checksum' "grep -q 'weevils.bundle.sig' '$w/state/curl' && ! grep -q 'weevils.bundle.sha256' '$w/state/curl'"
before 'the code before the installer' '^git -C .* remote set-url origin' '^install.sh --agent --lang en \[GIT_TERMINAL_PROMPT=0\]'
before 'cloudflared from Homebrew, without a question, after the install' '^install.sh --agent --lang en \[' '^brew install cloudflared \[NONINTERACTIVE=1\]'
before 'an earlier link agent is unloaded before the new one is loaded' '^launchctl bootout gui/[0-9]*/com.github.sc4rville.weevils-link' '^launchctl bootstrap gui/[0-9]*$'
before 'launchd runs the tunnel the file describes' '^launchctl bootstrap' '^cloudflared tunnel --no-autoupdate --url http://127.0.0.1:4179$'
before 'then the installer learns the public address' '^cloudflared tunnel' "^install.sh --agent --lang en --url $turl --no-update \["
check 'the agent file: label, kept alive, values XML-escaped' "grep -q '<string>com.github.sc4rville.weevils-link</string>' '$plist' && grep -q '<key>KeepAlive</key><true/>' '$plist' && grep -q 'Mac&amp;home/.local/share/weevils/link.log</string>' '$plist' && ! grep -q 'Mac&home' '$plist'"
check 'the tunnel log is where Linux has it' "grep -q '$turl' '$w/Mac&home/.local/share/weevils/link.log'"
check 'no systemd, no GNU-only flag, no tool a Mac lacks' "[ ! -s '$w/state/gnu' ]"
check 'the access code never leaves the machine in clear' "! grep -q '$code' '$w/state/curl'"
check 'nor goes into the install log: the link is in a file of the user alone' "! grep -q '$code' '$w/Mac&home/weevils-install.log' && grep -qx '$turl/#k=$code' '$w/Mac&home/.local/share/weevils/login-link'"
check 'only step names go out: event, step or title, and the sealed link (with the version installed)' "! grep '/r/' '$w/state/curl' | grep -v -e 'event=start\$' -e 'event=step --data-urlencode \(step=[a-z_]*\|title=[a-z ]*\)\$' -e 'event=done .*sealed=[A-Za-z0-9+/=]* --data-urlencode version=[0-9a-f]*\$' | grep -q ."
check 'openssl was not needed: a Mac seals with Node first' "! grep -q '^openssl' '$w/state/calls'"
check 'the terminal ends with the link and its QR code' "grep -q '^  $turl/#k=$code' '$w/out' && grep -q '\[QR of $turl/#k=$code\]' '$w/out'"
check 'no job noise from the password keep-alive (Terminated…)' "! grep -qi 'terminated' '$w/out'"

# ---------------------------------------------------------------- 2. root on a Mac
echo "— the same command with sudo (root)"
run root tty
check 'it stops' "[ '$rc' != 0 ] && [ '$(val state)' = failed ]"
check 'and says to run it without sudo' "printf '%s' \"\$(val error)\" | grep -q 'without sudo'"
check 'before creating a user or installing anything' "[ ! -s '$w/state/gnu' ] && [ ! -s '$w/state/calls' ]"

# ---------------------------------------------------------------- 3. no way to type the password
echo "— no terminal to type the password in, Homebrew missing"
run nopassword notty
check 'it stops' "[ '$rc' != 0 ] && [ '$(val state)' = failed ]"
check 'and says Homebrew needs the password of an administrator' "printf '%s' \"\$(val error)\" | grep -q 'Homebrew is missing.*password'"
check 'without touching git (no dialog) or Homebrew' "[ ! -s '$w/state/gnu' ] && ! grep -q -e '^git' -e '^homebrew' -e '^install.sh' '$w/state/calls'"

# ---------------------------------------------------------------- 4. a Mac already set up, reached without its screen
echo "— a Mac with Homebrew, no session on its screen (SSH), and nothing that can seal the link"
run bare tty
is 'the script still ends well, the page sees it done at the tunnel address, without a link' "$rc $(val state) $(val url) [$(val link)]" "0 done $turl []"
before 'Node was tried, then openssl' '^install.sh .* --no-update' '^openssl base64'
check 'the terminal says so and shows the link' "grep -q 'the setup page could not receive it' '$w/out' && grep -q '^  $turl/#k=$code' '$w/out'"
check 'no password asked, Homebrew not installed again' "! grep -q -e '^sudo' -e '^homebrew installed' '$w/state/calls'"
before 'an earlier background link is stopped, then a new one starts without launchd' '^pkill -u [0-9]* -f cloudflared tunnel' '^cloudflared tunnel --no-autoupdate --url http://127.0.0.1:4179$'
check 'no agent loaded, no agent file left' "! grep -q '^launchctl bootstrap' '$w/state/calls' && [ ! -e '$w/Mac&home/Library/LaunchAgents/com.github.sc4rville.weevils-link.plist' ]"
check 'no systemd, no GNU-only flag, no tool a Mac lacks' "[ ! -s '$w/state/gnu' ]"

# ---------------------------------------------------------------- 5. code that is not what the release key signed
echo "— the code changed on its way"
run tampered tty
check 'it stops, the page is told why' "[ '$rc' != 0 ] && [ '$(val state)' = failed ] && printf '%s' \"\$(val error)\" | grep -q 'signature'"
check 'nothing unpacked, nothing installed' "! grep -q -e '^git clone' -e '^install.sh' '$w/state/calls' && [ ! -e '$w/Mac&home/weevils' ]"

# ---------------------------------------------------------------- 6. Xcode installed, its license never accepted
echo "— a Mac with Xcode whose license was never accepted, no Homebrew, in a terminal"
run xcode tty
is 'the script ends well, the page sees it done' "$rc $(val state)" '0 done'
is 'the password is asked once, for both' "$(grep -c '^sudo -v' "$w/state/calls")" 1
before 'the license is accepted before Homebrew' '^xcodebuild -license accept' '^homebrew installed'
before '  … and before git clones' '^xcodebuild -license accept' '^git clone -q -b main'
check 'the terminal says so, in one line' "grep -q 'license was never accepted on this Mac, and git needs it: accepting it for you' '$w/out'"
check 'Xcode stays the developer folder' "[ -s '$w/state/devdir' ] && ! grep -q '^xcode-select --switch' '$w/state/calls'"
check 'no job noise (Terminated…), no tool a Mac lacks' "! grep -qi 'terminated' '$w/out' && [ ! -s '$w/state/gnu' ]"

echo "— the same Mac, run again: Homebrew already there, the license still waiting"
run xcode-rerun tty
is 'the script ends well' "$rc $(val state)" '0 done'
is 'the password is asked once, for the license alone' "$(grep -c '^sudo -v' "$w/state/calls")" 1
check 'it says why before asking' "grep -q 'git can.t run on this Mac yet: Apple.s developer tools need a quick fix. weevils makes it for you' '$w/out'"
check 'Homebrew is not installed again' "! grep -q '^homebrew installed' '$w/state/calls'"
before 'the license, then git' '^xcodebuild -license accept' '^git clone -q -b main'

echo "— the license waiting, no terminal to type the password in"
run xcode-notty notty
check 'it stops before git, the page is told why' "[ '$rc' != 0 ] && [ '$(val state)' = failed ] && ! grep -q '^git clone' '$w/state/calls'"
check 'with the one command to run' "printf '%s' \"\$(val error)\" | grep -q 'sudo xcodebuild -license accept'"

echo "— the license could not be accepted"
run xcode-refused tty
check 'it stops before git, with the one command to run' "[ '$rc' != 0 ] && ! grep -q '^git clone' '$w/state/calls' && grep -q 'Run this once in this terminal.*sudo xcodebuild -license accept' '$w/out'"

echo "— the developer folder is an Xcode that is gone, the Command Line Tools there, Homebrew there"
run xcode-stale tty
is 'the script ends well' "$rc $(val state)" '0 done'
is 'the password is asked once' "$(grep -c '^sudo -v' "$w/state/calls")" 1
before 'switched to the Command Line Tools, then git' '^xcode-select --switch /Library/Developer/CommandLineTools' '^git clone -q -b main'
check 'no license touched, said in one line' "! grep -q '^xcodebuild' '$w/state/calls' && grep -q 'point to an Xcode that can.t run here: switching them to the Command Line Tools' '$w/out'"

echo "— the same, on a new Mac: no Command Line Tools, no Homebrew"
run xcode-stale-fresh tty
is 'the script ends well' "$rc $(val state)" '0 done'
is 'the password is asked once, for everything' "$(grep -c '^sudo -v' "$w/state/calls")" 1
check 'the Command Line Tools installed without a dialog, then switched to' "[ \"\$(grep -e '^softwareupdate -i' -e '^xcode-select --switch' '$w/state/calls' | tail -2 | cut -d' ' -f1)\" = \"\$(printf 'softwareupdate\\nxcode-select')\" ]"
before '  … switched to before Homebrew' '^xcode-select --switch' '^homebrew installed'
before '  … and before git' '^xcode-select --switch' '^git clone -q -b main'
check 'no job noise, no tool a Mac lacks' "! grep -qi 'terminated' '$w/out' && [ ! -s '$w/state/gnu' ]"

# ---------------------------------------------------------------- 9. an agent asked to run the line
echo "— an agent (Claude Code) runs the line on a new Mac: no Homebrew, no Command Line Tools, no terminal"
run agent notty
is 'it stops without an error, the page not told of a failure' "$rc $(val state)" '0 running'
check 'a Terminal window opens on the same line, for the password' "grep -q '^open -a Terminal .*/finish-install.command' '$w/state/calls' && grep -qx \"curl -fsSL $base/install.sh | bash -s -- --pairing-code \$(sed 's/.* //' '$w/command')\" '$w/state/terminal.command'"
check 'the agent is told so, in one line it can pass on' "grep -q 'one step needs your Mac password (Homebrew), which only you can type: a Terminal window just opened for it' '$w/out'"
check 'nothing asked or installed here: no password prompt, no Homebrew, no git' "! grep -q -e '^sudo -v' -e '^homebrew' -e '^git' '$w/state/calls' && [ ! -s '$w/state/gnu' ]"
echo "— the person types the password in that window"
# What Terminal runs: the file itself (it removes itself), as the person at the screen (no agent there).
agent='' in_mac tty "bash '$w/Mac&home/.local/share/weevils/finish-install.command'" agent >"$w/out2" 2>&1 </dev/null || rc=$?
st=$(node "$work/page.mjs" status "$base" "$w/job.json")
is 'the install ends well, the page sees it done' "$rc $(val state)" '0 done'
is 'the password is asked once' "$(grep -c '^sudo -v' "$w/state/calls")" 1
before 'Homebrew (and the Command Line Tools) before git clones' '^homebrew installed' '^git clone -q -b main'
check 'the window cleans up its file' "[ ! -e '$w/Mac&home/.local/share/weevils/finish-install.command' ]"

echo "— an agent runs it where Xcode's license was never accepted (no Homebrew either)"
run agent-xcode notty
check 'a Terminal window opens for the password, nothing touched here' "[ '$rc' = 0 ] && grep -q '^open -a Terminal' '$w/state/calls' && ! grep -q -e '^xcodebuild' -e '^git' -e '^homebrew' '$w/state/calls'"
agent='' in_mac tty "bash '$w/Mac&home/.local/share/weevils/finish-install.command'" agent-xcode >"$w/out2" 2>&1 </dev/null || rc=$?
st=$(node "$work/page.mjs" status "$base" "$w/job.json")
is 'in that window: done, the password asked once' "$rc $(val state) $(grep -c '^sudo -v' "$w/state/calls")" '0 done 1'
before 'the license accepted before git' '^xcodebuild -license accept' '^git clone -q -b main'

echo "— the line of an older page (or npx weevils): the pairing code alone"
LINE_EDIT='s/ -- --pairing-code / /' run legacy tty
is 'still works' "$rc $(val state)" '0 done'

# ---------------------------------------------------------------- 8. nothing picked on the page: nothing opened
echo "— a computer whose page picked nothing (or « only on this computer »)"
run private tty
is 'the script ends well, the page sees it done on this computer only' "$rc $(val state) $(val mode)" '0 done local'
check 'no link to the Internet: no relay, no tunnel, no cloudflared' "! grep -q -e '^cloudflared' -e '^brew install cloudflared' -e '^launchctl bootstrap' '$w/state/calls' && ! grep -qi -e 'trycloudflare' -e 'tryweevils' '$w/state/curl'"
check 'no scary notice, and the terminal says it stays here' "! grep -q 'public HTTPS link' '$w/out' && grep -q 'weevils stays on this computer' '$w/out'"

# ---------------------------------------------------------------- 7. git fails to unpack the code
echo "— git cannot unpack the code"
run clonefail tty
check 'the real cause is said, on the page and in the terminal' "printf '%s' \"\$(val error)\" | grep -q 'could not unpack weevils: fatal: write error: No space left on device' && grep -q 'No space left on device' '$w/out'"
check 'no half-made folder is left for the next run' "[ ! -e '$w/Mac&home/weevils' ]"

echo
echo "$pass passed, $failed failed"
[ "$failed" = 0 ] || { [ -n "${WVTEST_KEEP:-}" ] || echo "(WVTEST_KEEP=1 keeps the logs)"; exit 1; }
