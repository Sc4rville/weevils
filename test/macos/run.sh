#!/usr/bin/env bash
# Tests install.sh on a fake Mac, in Docker: the bash 3.2 of macOS, BSD rules in front of the GNU tools (fake/bsd-strict),
# fakes of launchd, Homebrew, the Keychain, sudo… (fake/). One command, ends with PASS or FAIL.
#
#   test/macos/run.sh             all scenarios
#   test/macos/run.sh <name>      one of: brew nobrew password intel ssh xcode node
#
# It installs the HEAD commit of this repo (commit first). KEEP=1 keeps the containers. What it can't prove: node runs
# as Linux in the container (process.platform is "linux"), so the server's own macOS branches are only unit-tested;
# launchd, Homebrew and the Keychain are fakes. weevils' own Node.js (install.sh's NODE_PIN, nodejs.org's darwin build)
# can't run here either: each fake Mac starts with a stand-in already unpacked where install.sh puts it (fake/setup.sh),
# and the scenario node runs install.sh's download, check and unpack of it with the Mac's own tools. docs/ci/macos.yml runs test/macos/real-mac.sh on a real Mac.
set -uo pipefail
root=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
only=${1:-all}
image=weevils-mac-test-img:$$
work=$(mktemp -d)
containers=()
fails=0 passes=0

# A complete installation can occupy over a gigabyte. Keep only the machines
# needed for the current scenario, unless the caller asked to inspect them.
release_copies() {
  [ "${KEEP:-0}" != 1 ] || return 0
  local box_id
  for box_id in ${containers[@]+"${containers[@]}"}; do
    docker rm -f "$box_id" >/dev/null 2>&1 || true
  done
  containers=()
}

cleanup() {
  if [ "${KEEP:-0}" = 1 ]; then echo "kept: ${containers[*]:-}"; else
    release_copies
    docker image rm "$image" >/dev/null 2>&1
  fi
  rm -rf "$work"
}
trap cleanup EXIT
say() { printf '\n\e[30;43m %s \e[0m\n' "$*"; }
run_heavy() { if command -v heavy >/dev/null 2>&1; then heavy "$@"; else "$@"; fi; }
check() { # check "description" command…
  local d=$1; shift
  if "$@" >"$work/out" 2>&1; then passes=$((passes + 1)); printf '  \e[32mok\e[0m   %s\n' "$d"
  else fails=$((fails + 1)); printf '  \e[31mFAIL\e[0m %s\n' "$d"; sed 's/^/       /' "$work/out" | tail -15; fi
}
sum() { sed -n '/^--- weevils summary ---$/,/^--- end ---$/p' "$work/$1.log" | sed -n "s/^$2=//p" | tail -1; }
in_mac() { docker exec "$c" bash -c "$1"; }
up() { in_mac 'n=0; until curl -sf -m 2 -o /dev/null 127.0.0.1:4179/api/me; do n=$((n+1)); [ $n -lt 30 ] || exit 1; sleep 1; done'; }
down() { in_mac 'n=0; while curl -sf -m 2 -o /dev/null 127.0.0.1:4179/api/me; do n=$((n+1)); [ $n -lt 20 ] || exit 1; sleep 1; done'; }
no_gnuisms() { in_mac '! [ -s /var/fakemac/gnuisms.log ] || { cat /var/fakemac/gnuisms.log; exit 1; }'; }

# new_mac <name> <ctl…>: a fresh fake Mac with this repo's HEAD as its "GitHub", set up by fake/ctl.
new_mac() {
  release_copies
  c=weevils-mac-test-$1-$$; shift
  containers+=("$c")
  docker run -d --name "$c" "$image" >/dev/null
  docker cp "$work/weevils.git" "$c:/srv/weevils.git"
  docker exec -u 0 "$c" sh -c 'chown -R 501:20 /srv/weevils.git; for x in git-upload-pack git-receive-pack; do ln -sf /opt/real/bin/git /opt/real/bin/$x; done'
  local x; for x in "$@"; do docker exec -u 0 "$c" /opt/fakemac/ctl $x; done
}
# install <log> <args…>: clone, then ./install.sh, as the person.
install() {
  local log=$1; shift
  in_mac "cd ~ && { [ -d weevils ] || git clone -q /srv/weevils.git weevils; } && cd weevils && git remote set-url origin /srv/weevils.git && ./install.sh $*" >"$work/$log.log" 2>&1
  echo $? >"$work/$log.rc"
}
# install_here <log> <args…>: ./install.sh of the clone already there (its git commands would refuse on some Macs).
install_here() {
  local log=$1; shift
  in_mac "cd ~/weevils && ./install.sh $*" >"$work/$log.log" 2>&1
  echo $? >"$work/$log.rc"
}
rc() { cat "$work/$1.rc"; }

say "building the fake Mac"
ctx=$work/ctx; mkdir -p "$ctx"
cp -a "$root/test/macos/Dockerfile" "$root/test/macos/fake" "$root/package.json" "$root/package-lock.json" "$ctx/"
sed -n 's/^NODE_PIN=//p' "$root/install.sh" >"$ctx/fake/node-pin"
run_heavy docker build -q -t "$image" "$ctx" >/dev/null || { echo "FAIL docker build"; exit 1; }
git clone -q --bare "$root" "$work/weevils.git"
echo "testing $(git -C "$root" log -1 --format='%h %s')"

if [ "$only" = all ] || [ "$only" = brew ]; then
  say "brew: Apple Silicon, Homebrew there, a session on the screen"
  new_mac brew brew
  install brew --agent --lang en
  check "exit code 0" [ "$(rc brew)" = 0 ]
  check "status=ok, os=macos, arch=arm64, service=launchd" [ "$(sum brew status) $(sum brew os) $(sum brew arch) $(sum brew service)" = "ok macos arm64 launchd" ]
  check "the plist: label, runs ~/.local/bin/weevilsd (not node), KeepAlive, AbandonProcessGroup, LANG" in_mac 'python3 - <<EOF
import plistlib, os
d = plistlib.load(open(os.path.expanduser("~/Library/LaunchAgents/com.github.sc4rville.weevilsd.plist"), "rb"))
assert d["Label"] == "com.github.sc4rville.weevilsd" and d["ProgramArguments"] == [os.path.expanduser("~/.local/bin/weevilsd")], d
assert d["KeepAlive"] and d["RunAtLoad"] and d["AbandonProcessGroup"], d
assert "PATH" not in d["EnvironmentVariables"] and d["EnvironmentVariables"]["LANG"].endswith("UTF-8"), d
EOF'
  check "  … service.conf: weevils' own node (never Homebrew's), PATH" in_mac '. ~/.config/weevils/service.conf && python3 -c "
import os, sys
assert os.path.realpath(sys.argv[2]) == os.path.expanduser(\"~/.local/share/weevils/node/bin/node\"), sys.argv[2]
p = sys.argv[1].split(\":\")
assert \"/opt/homebrew/bin\" in p and os.path.expanduser(\"~/.local/bin\") in p and len(p) == len(set(p)), p" "$WEEVILS_PATH" "$WEEVILS_NODE"'
  check "the update agent: weevils-update every 25 minutes, not at load" in_mac 'python3 - <<EOF
import plistlib, os
d = plistlib.load(open(os.path.expanduser("~/Library/LaunchAgents/com.github.sc4rville.weevils-update.plist"), "rb"))
assert d["Label"] == "com.github.sc4rville.weevils-update" and d["ProgramArguments"] == [os.path.expanduser("~/.local/bin/weevils-update")], d
assert d["StartInterval"] == 1500 and not d["RunAtLoad"] and "KeepAlive" not in d, d
EOF'
  check "  … loaded in launchd" in_mac 'launchctl print gui/501/com.github.sc4rville.weevils-update >/dev/null'
  check "  … its lock is a folder where flock is missing" in_mac 'command -v flock >/dev/null || { mkdir -p ~/.local/share/weevils/update.lock.d && echo $$ >~/.local/share/weevils/update.lock.d/pid && ~/.local/bin/weevils-update && [ -d ~/.local/share/weevils/update.lock.d ] && rm -rf ~/.local/share/weevils/update.lock.d; }'
  check "weevilsd answers, started by launchd" up
  # (The stand-in node is a script that runs the container's node: the process is named node here, weevils on a Mac.)
  check "  … as node's copy named weevils (macOS's prompts say weevils, not node)" in_mac 'p=$(launchctl print gui/501/com.github.sc4rville.weevilsd | sed -n "s/^[[:space:]]*pid = \([0-9]*\).*/\1/p"); ps -o args= -p "$p" | grep -q "server/index.ts" && cmp -s ~/.local/share/weevils/bin/weevils ~/.local/share/weevils/node/bin/node'
  check "weevils-service status: running under launchd" in_mac '~/.local/bin/weevils-service status | grep -q "running (pid [0-9]*, launchd)"'
  check "the hooks are in ~/.claude/settings.json" in_mac 'grep -q weevils-hook ~/.claude/settings.json'
  check "restart: a new pid, answers again" in_mac 'p() { launchctl print gui/501/com.github.sc4rville.weevilsd | sed -n "s/^[[:space:]]*pid = \([0-9]*\).*/\1/p"; }; a=$(p); ~/.local/bin/weevils-service restart >/dev/null; sleep 3; b=$(p); [ -n "$b" ] && [ "$a" != "$b" ]'
  check "killed: launchd starts it again" in_mac 'kill -9 $(launchctl print gui/501/com.github.sc4rville.weevilsd | sed -n "s/^[[:space:]]*pid = \([0-9]*\).*/\1/p"); sleep 8'
  check "  … and it answers" up
  in_mac '~/.local/bin/weevils-service stop' >/dev/null 2>&1
  check "stop: nothing answers" down
  in_mac '~/.local/bin/weevils-service start' >/dev/null 2>&1
  check "start: it answers" up
  code=$(in_mac 'cat ~/.config/weevils/secret')
  calls=$(in_mac 'wc -l </var/fakemac/calls.log' | tr -d ' ')
  install brew2 --agent --lang en
  check "a second run: status=ok, same access code" [ "$(sum brew2 status) $(in_mac 'cat ~/.config/weevils/secret')" = "ok $code" ]
  # macOS announces every load of an agent ("Background Items Added"): an unchanged one is restarted in place.
  check "  … weevilsd restarted in place (kickstart -k), no agent loaded again" in_mac "tail -n +$((calls + 1)) /var/fakemac/calls.log >/tmp/calls2 && grep -q 'launchctl kickstart -k gui/501/com.github.sc4rville.weevilsd' /tmp/calls2 && ! grep -E 'launchctl (bootstrap|bootout)' /tmp/calls2"
  check "  … and it answers" up
  check "--domain is refused on a Mac" in_mac '! ~/weevils/install.sh --agent --domain example.com >/tmp/d.log 2>&1 && grep -q "status=failed" /tmp/d.log'
  check "no crontab, no GNU-only usage" sh -c "docker exec $c sh -c '! grep -q crontab /var/fakemac/calls.log'"
  check "  (gnuisms.log empty)" no_gnuisms
  in_mac '~/weevils/install.sh --uninstall --yes' >/dev/null 2>&1
  check "uninstall: plist and commands gone, nothing answers" in_mac '[ ! -e ~/Library/LaunchAgents/com.github.sc4rville.weevilsd.plist ] && [ ! -e ~/Library/LaunchAgents/com.github.sc4rville.weevils-update.plist ] && [ ! -e ~/.local/bin/weevils-service ]'
  check "  … nothing answers" down
fi

if [ "$only" = all ] || [ "$only" = nobrew ]; then
  say "nobrew: Apple Silicon, no Homebrew, sudo without a password, Claude Code's login in the Keychain"
  new_mac nobrew "sudo nopasswd" "keychain on"
  install nobrew --agent --lang fr
  check "status=ok, Homebrew installed by the installer" sh -c "[ '$(sum nobrew status)' = ok ] && docker exec $c grep -q homebrew-install /var/fakemac/calls.log"
  check "claude_logged=yes from the Keychain" [ "$(sum nobrew claude_logged)" = yes ]
  check "weevilsd answers" up
  check "no GNU-only usage" no_gnuisms
fi

if [ "$only" = all ] || [ "$only" = password ]; then
  say "password: Apple Silicon, no Homebrew, sudo wants a password, run by an agent"
  new_mac password
  install password --agent --lang en
  check "exit code 3, status=needs_sudo, needs=Homebrew" [ "$(rc password) $(sum password status) $(sum password needs)" = "3 needs_sudo Homebrew" ]
  check "retry is the same install, without --agent" sh -c "[ '$(sum password retry)' = 'cd /Users/mac/weevils && ./install.sh --lang en' ]"
  check "nothing installed" in_mac '[ ! -e ~/Library/LaunchAgents/com.github.sc4rville.weevilsd.plist ] && [ ! -e ~/.config/weevils/env ]'
fi

if [ "$only" = all ] || [ "$only" = intel ]; then
  say "intel: Intel Mac, no Homebrew, tools missing"
  new_mac intel "arch x86_64" "sudo nopasswd"
  install intel --agent --lang en
  check "status=failed, names the missing tools, Homebrew's installer never fetched" sh -c "[ '$(sum intel status)' = failed ] && grep -q 'Missing: tmux jq' '$work/intel.log' && ! grep -q 'Missing: tmux jq node' '$work/intel.log' && ! docker exec $c grep -q homebrew-install /var/fakemac/calls.log"
  check "nothing installed" in_mac '[ ! -e ~/.config/weevils/env ]'
fi

if [ "$only" = all ] || [ "$only" = ssh ]; then
  say "ssh: no session on the Mac's screen (SSH only)"
  new_mac ssh brew "gui off"
  install ssh --agent --lang en
  check "status=ok, service=background, no plist" sh -c "[ '$(sum ssh status) $(sum ssh service)' = 'ok background' ] && docker exec $c sh -c '[ ! -e ~/Library/LaunchAgents/com.github.sc4rville.weevilsd.plist ]'"
  check "weevilsd answers" up
  in_mac '~/.local/bin/weevils-service stop' >/dev/null 2>&1
  check "stop: nothing answers (without setsid)" down
  in_mac '~/.local/bin/weevils-service start' >/dev/null 2>&1
  check "start: it answers" up
  check "no GNU-only usage" no_gnuisms
fi

if [ "$only" = all ] || [ "$only" = xcode ]; then
  say "xcode: Xcode (the full app) whose license was never accepted, Homebrew there"
  # Cloned first: Apple's git refuses while the license waits.
  new_mac xcode brew "sudo nopasswd"
  in_mac 'git clone -q /srv/weevils.git ~/weevils'
  docker exec -u 0 "$c" /opt/fakemac/ctl xcode license
  check "git refuses before the install (the trap)" in_mac '! git --version'
  install_here xcode --agent --lang en
  check "status=ok" [ "$(sum xcode status)" = ok ]
  check "  … the license accepted as root, said in one line" sh -c "docker exec $c grep -q 'xcodebuild -license accept (uid 0)' /var/fakemac/calls.root.log && grep -q 'license was never accepted on this Mac, and git needs it: accepting it for you' '$work/xcode.log'"
  check "  … Xcode stays the developer folder, Apple's git runs again" in_mac '[ "$(xcode-select -p)" = /Applications/Xcode.app/Contents/Developer ] && git --version'
  check "weevilsd answers" up

  say "xcode-missing: the developer folder is an Xcode that is gone, the Command Line Tools there"
  new_mac xcodemissing brew "sudo nopasswd"
  in_mac 'git clone -q /srv/weevils.git ~/weevils'
  docker exec -u 0 "$c" /opt/fakemac/ctl xcode missing
  check "git refuses before the install" in_mac '! git --version'
  install_here xcodemissing --agent --lang en
  check "status=ok" [ "$(sum xcodemissing status)" = ok ]
  check "  … switched to the Command Line Tools as root, said in one line, no license touched" sh -c "docker exec $c grep -q 'xcode-select --switch /Library/Developer/CommandLineTools' /var/fakemac/calls.root.log && ! docker exec $c grep -q 'xcodebuild' /var/fakemac/calls.root.log && grep -q 'point to an Xcode that can.t run here: switching them to the Command Line Tools' '$work/xcodemissing.log'"
  check "  … Apple's git runs" in_mac '[ "$(xcode-select -p)" = /Library/Developer/CommandLineTools ] && git --version'

  say "xcode-missing-noclt: the same, without the Command Line Tools"
  new_mac xcodenoclt brew "sudo nopasswd"
  in_mac 'git clone -q /srv/weevils.git ~/weevils'
  docker exec -u 0 "$c" sh -c '/opt/fakemac/ctl xcode missing && /opt/fakemac/ctl clt off'
  install_here xcodenoclt --agent --lang en
  check "status=ok" [ "$(sum xcodenoclt status)" = ok ]
  check "  … the Command Line Tools installed (softwareupdate, as root), then switched to" sh -c "docker exec $c grep -q 'softwareupdate -i Command Line Tools for Xcode-16.2 (uid 0)' /var/fakemac/calls.root.log && grep -q 'installing Apple.s Command Line Tools' '$work/xcodenoclt.log'"
  check "  … Apple's git runs" in_mac '[ "$(xcode-select -p)" = /Library/Developer/CommandLineTools ] && git --version'

  say "xcode-password: the same Mac, sudo wants a password, run by an agent"
  new_mac xcodepw brew "sudo nopasswd"
  in_mac 'git clone -q /srv/weevils.git ~/weevils'
  docker exec -u 0 "$c" sh -c '/opt/fakemac/ctl xcode license && /opt/fakemac/ctl sudo password'
  install_here xcodepw --agent --lang en
  check "exit code 3, status=needs_sudo, needs=Apple developer tools" [ "$(rc xcodepw) $(sum xcodepw status) $(sum xcodepw needs)" = "3 needs_sudo Apple developer tools" ]
  check "retry is the same install, without --agent" sh -c "[ '$(sum xcodepw retry)' = 'cd /Users/mac/weevils && ./install.sh --lang en' ]"
  check "nothing installed" in_mac '[ ! -e ~/Library/LaunchAgents/com.github.sc4rville.weevilsd.plist ] && [ ! -e ~/.config/weevils/env ]'
fi

if [ "$only" = all ] || [ "$only" = node ]; then
  say "node: weevils' own Node.js, fetched, checked and unpacked with the Mac's own tools"
  new_mac node
  in_mac 'rm -rf ~/.local/share/weevils/node && git clone -q /srv/weevils.git ~/weevils'
  check "a file whose SHA-256 is not the pinned one: refused, nothing unpacked" in_mac '! /opt/fakemac/node-user-check 0000000000000000000000000000000000000000000000000000000000000000 2>/tmp/e && grep -q "checksum mismatch" /tmp/e && [ ! -e ~/.local/share/weevils/node ]'
  check "downloaded, checked (shasum), unpacked (tar): node, npm and npx in ~/.local/bin" in_mac '/opt/fakemac/node-user-check real && [ "$(~/.local/bin/node -v)" = "$(sed -n "s/^NODE_PIN=//p" ~/weevils/install.sh)" ] && [ -L ~/.local/bin/npm ] && [ -L ~/.local/bin/npx ] && ~/.local/bin/node -e 0'
  check "  … npm runs with no other node on the Mac, its global packages go there too" in_mac 'grep -qx "prefix=$HOME/.local/share/weevils/node" ~/.npmrc'
  check "--private (a Mac with a node of its own): nothing in ~/.local/bin" in_mac 'rm -rf ~/.local/share/weevils/node ~/.local/bin ~/.npmrc && /opt/fakemac/node-user-check real --private && [ ! -e ~/.local/bin ] && [ -x ~/.local/share/weevils/node/bin/node ]'
  check "no GNU-only usage" no_gnuisms
fi

echo
if [ "$fails" = 0 ]; then echo "PASS ($passes checks)"; else echo "FAIL ($fails of $((passes + fails)) checks)"; exit 1; fi
