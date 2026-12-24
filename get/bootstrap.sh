#!/bin/sh
# weevils — its installer, the same file for everyone:  curl -fsSL https://tryweevils.scarville.tech | sh
# (also https://get.scarville.tech/install.sh, SHA-256: https://get.scarville.tech/install.sh.sha256). Full security
# notes: https://get.scarville.tech/security (SECURITY.md). Read by sh or bash: the script itself is bash, written for
# bash 3.2 and BSD tools as well as Linux, handed to bash whole (below).
# Usage: curl -fsSL https://tryweevils.scarville.tech | sh     Nothing to add: at the end, your phone's link and its QR
#          code are here, in the terminal, and weevils opens in this computer's browser.
#        … | sh -s -- [--no-link | --tailscale | --funnel] [--handle=<name>] [--no-auto-update] [--no-permission-prompts]  (still accepted:
#          agents already work on their own by default)
#        … | bash -s -- --pairing-code <setup id> [options]   from a setup page that follows the install (a server,
#          Windows, npx weevils <setup id>). The setup id alone, without --pairing-code, works too (older pages). The
#          pairing code only lets this script tell the page that opened it how far the install is.
#
# WHAT IT IS: weevils lets you watch and drive the Claude Code / Codex sessions of this machine from your phone. Its
# agents run HERE, as you, with your files. They work on their own by default (no permission prompt at each command),
# on a computer as on a rented server; in the app, you can have them ask before acting, for everything or one session.
#
# WHAT IT DOES, as you, in your home folder:
#   1. Downloads the weevils code, checks its signature against the release key pinned below (refused if it does not
#      check), puts it in ~/weevils and runs its installer, ~/weevils/install.sh --agent. That adds Node.js 22 (an
#      official build of nodejs.org, a version pinned in the installer and checked against the SHA-256 written there,
#      in ~/.local/share/weevils/node: always on a Mac, when missing on Linux) and Claude Code
#      (Anthropic's installer) if missing, a background service (weevilsd, on 127.0.0.1 only), a few commands in
#      ~/.local/bin, its hooks in ~/.claude/settings.json, and a timer that installs new signed versions (opt out:
#      --no-auto-update, or in the app's settings).
#   2. System tools that are missing (git, curl, tmux, jq, python3): on Debian/Ubuntu, apt downloads your
#      distribution's own signed packages as you (apt-get download) and they are unpacked in
#      ~/.local/share/weevils/sys, never installed system-wide: no root, no password. Elsewhere, or if that fails, it
#      shows the one command ("sudo dnf install -y tmux jq") and asks your password for that command alone, then
#      forgets it (sudo -k). On a Mac: Homebrew's own installer, only if Homebrew is missing, and Apple's developer
#      tools, only if git can't run: Xcode's license accepted (sudo xcodebuild -license accept) when an Xcode app is
#      the active one, else the Command Line Tools as the active folder (sudo xcode-select --switch), installed first
#      when missing. Your password once for both, forgotten after (sudo -k).
#   3. A computer: gives weevils a stable HTTPS address so your phone and your chat apps reach it from anywhere,
#      https://<name>.tryweevils.scarville.tech (--handle=<name> picks the name; else one from your user name). weevils
#      keeps one outgoing connection to the weevils relay (server/link-relay.ts, run by Scarville at that address),
#      which passes each request for that name down it to 127.0.0.1; the relay holds only a hash of the address's
#      token, logs no address and no content, but like any HTTPS proxy it decrypts what passes through it. If the
#      relay cannot be reached: a Cloudflare quick tunnel instead (user service weevils-link; cloudflared from
#      Cloudflare's GitHub release, checked against the SHA-256 GitHub publishes), whose address changes at each start.
#      THIS COMPUTER THEN ANSWERS FROM THE INTERNET: anyone who has the address reaches weevils' login page, and anyone
#      with your access code (144 random bits on a new install; wrong codes wait and are capped) drives your agents, as
#      you. To avoid it: --no-link (no link, weevils stays on this machine; reach it later through Tailscale, a private
#      network between your own devices).
#   4. Tells the setup service how far it is, for its register of installs: step names only, then your weevils'
#      address, never your access code (with a pairing code, the page that opened it follows along, and gets the login
#      link sealed with a key only that page holds). At the start, so the service knows a server from a computer: the
#      system's name (uname -s), whether systemd runs it, whether the address the service sees is one of this
#      machine's own (yes: that address, which the service just gave it), and the language of this terminal (en/fr).
#   5. At the end, on a computer: your phone's link and its QR code in this terminal, and weevils opened in this
#      computer's browser (http://127.0.0.1, where this computer's own browser signs in without the code).
#   Run as root (that is how a fresh server starts it): it installs for a regular user with passwordless sudo.
#
# WHAT IT NEVER DOES: send your files, code, conversations or keys anywhere; open a port on your router or firewall;
# keep a password; run anything from the setup service that is not signed by the release key.
#
# THE CODE IT RUNS, to read before: https://github.com/Sc4rville/weevils (public). Each code bundle served to
# installs (/weevils.bundle, one commit « weevils <rev> ») holds the files of public commit <rev>, minus the paths
# listed in scripts/release-policy.json. Its signature: /weevils.bundle.sig (check with ssh-keygen -Y verify and /release-key.pub); SHA-256:
# /weevils.bundle.sha256.
#
# UNDO, in one line:  ~/weevils/install.sh --uninstall --purge && rm -rf ~/weevils
# The installer's full log stays here, in ~/weevils-install.log (without the access code: the login link is in
# ~/.local/share/weevils/login-link, readable by the user only).

# « | sh » runs dash on Ubuntu and bash in its POSIX mode on a Mac, and the script is bash: written whole to a file
# of this user's alone, then run by bash, which deletes it first. A download cut short runs nothing: bash starts on
# the last line only. (No « bash -c "$(cat <<…)" »: macOS's bash 3.2 misreads a here-document inside $( ).)
command -v bash >/dev/null 2>&1 || { printf '  weevils · bash is missing on this machine: install it, then paste the line again.\n' >&2; exit 1; }
_wv=$(umask 077; mktemp "${TMPDIR:-/tmp}/weevils-install.XXXXXX") || { printf '  weevils · could not write in %s\n' "${TMPDIR:-/tmp}" >&2; exit 1; }
cat >"$_wv" <<'WEEVILS_BASH'
set -euo pipefail
rm -f "$0"

# The whole script is one function, called on the last line.
_weevils_get() {
  BASE=@BASE@ SID=@SID@ UI_LANG=@LANG@ MODE=@MODE@ REACH=@REACH@ REPO=@REPO@ BUNDLE=@BUNDLE@
  PUB=@PUB@ LINE=@LINE@
  # The shared copy (get.scarville.tech/install.sh): a setup id, when one comes as an argument, and this setup's
  # settings are read as plain values, checked one by one (nothing fetched here is run). Without one (the line with no
  # code), the service starts a setup for this install and says so the same way.
  # Options: --no-link (a computer: no web address of its own, weevils stays on this machine), --no-auto-update (never
  # fetch a new version by itself), --no-permission-prompts (agents act without asking: the default now; on a
  # computer as on a server). opts keeps them, to start this same install again (as another user, in another window).
  local link=1 route='' extra=() prompts=1 handle='' given='' opts=() CODELESS=0
  while [ $# -gt 0 ]; do
    case $1 in
      --pairing-code) [ $# -lt 2 ] || { given=$2; shift; } ;;
      --pairing-code=*) given=${1#--pairing-code=} ;;
      --no-link) link=0; opts+=("$1") ;;
      --tailscale | --funnel)
        [ -z "$route" ] || exit 2
        route=$1; opts+=("$1") ;;
      # The name of the computer's stable address, https://<name>.tryweevils.scarville.tech (else one from the user's name).
      --handle=*) handle=$(printf '%s' "${1#--handle=}" | tr -cd 'a-zA-Z0-9-' | tr 'A-Z' 'a-z' | cut -c1-30); opts+=("$1") ;;
      --no-auto-update) extra+=(--no-auto-update); opts+=("$1") ;;
      --no-permission-prompts) prompts=0; opts+=("$1") ;;
      -*) ;;
      *) [ -n "$given" ] || given=$1 ;;
    esac
    shift
  done
  OS=$(uname -s)
  # The address the setup service sees this machine from, when it is on one of the machine's own interfaces: a
  # server's is, a computer at home asks through its box's. The service names it (/ip), the machine only answers
  # whether it holds it: none of its other addresses leaves. Linux only (a Mac is never a server).
  own_address() {
    local seen addrs
    [ "$OS" = Linux ] || return 0
    seen=$(curl -fsS -m 10 "$BASE/ip" 2>/dev/null) || return 0
    [[ $seen =~ ^[0-9a-f.:]{2,39}$ ]] || return 0
    addrs=$({ ip -o addr show 2>/dev/null | awk '{ print $4 }'; hostname -I 2>/dev/null; } || true)
    case " $(printf '%s\n' $addrs | sed 's,/.*,,' | tr '\n' ' ')" in *" $seen "*) printf '%s' "$seen" ;; esac
  }
  if [ -z "$SID" ]; then
    local kv k v sd=0 here=en made=''
    # What this machine is, so the setup service picks its way in by itself (a server, or a computer with a link of
    # its own for the phone): its system, whether systemd runs it, and own_address; for the line with no code, the
    # language of this terminal too. Nothing else (no name, no user).
    [ ! -d /run/systemd/system ] || sd=1
    if [ -n "$given" ]; then
      [[ $given =~ ^[a-z2-9]{10}$ ]] || { printf '  weevils · "%s" is not a setup code. To install, paste this line alone: curl -fsSL %s | sh\n' "$given" "$LINE" >&2; exit 1; }
      SID=$given
      kv=$(curl -fsS -m 30 -G --data-urlencode "os=$OS" --data-urlencode "systemd=$sd" --data-urlencode "own=$(own_address)" "$BASE/i/$SID.env") || { printf '  weevils · this setup link has expired: open the setup page again.\n' >&2; exit 1; }
    else
      case ${LC_ALL:-${LC_MESSAGES:-${LANG:-}}} in fr*) here=fr ;; esac
      kv=$(curl -fsS -m 30 -G --data-urlencode "os=$OS" --data-urlencode "systemd=$sd" --data-urlencode "own=$(own_address)" --data-urlencode "lang=$here" "$BASE/i/new.env") || { printf '  weevils · %s does not answer right now: paste the same line again in a minute.\n' "$LINE" >&2; exit 1; }
    fi
    while IFS='=' read -r k v; do
      case $k in
        sid) [[ $v =~ ^[a-z2-9]{10}$ ]] && made=$v || true ;;
        line) [ "$v" != 1 ] || CODELESS=1 ;;
        lang) [[ $v =~ ^(en|fr)$ ]] && UI_LANG=$v || true ;;
        mode) [[ $v =~ ^[a-z]{1,8}$ ]] && MODE=$v || true ;;
        reach) [[ $v =~ ^[A-Za-z0-9.:/_-]{0,200}$ ]] && REACH=$v || true ;;
        pub) [[ $v =~ ^[A-Za-z0-9+/=]+$ ]] && [ ${#v} -ge 200 ] && [ ${#v} -le 800 ] && PUB=$v || true ;; # no {200,800}: macOS caps a repeat at 255
      esac
    done <<<"$kv"
    [ -n "$SID" ] || SID=$made
    # A setup from a page has that page's key; a setup of the line with no code has none (nobody's page follows it).
    [ -n "$SID" ] && [ -n "$MODE" ] && { [ -n "$PUB" ] || [ "$CODELESS" = 1 ]; } || { printf '  weevils · this setup link has expired: open the setup page again.\n' >&2; exit 1; }
  fi
  # A Mac is never a server (Caddy and --domain are Linux only): a server's settings, from a setup decided before the
  # machine said what it is, take a computer's way instead, with a link of its own for the phone.
  if [ "$OS" = Darwin ] && [ "$MODE" = vps ]; then MODE=pc REACH=''; fi
  # The generated server name points permanently at one IP. A fresh server
  # should get the same portable phone link as a laptop. Keep explicit routes.
  if [ "$MODE" = vps ] && [[ "$REACH" =~ ^[0-9a-fA-F-]+\.sslip\.io$ ]] && [ ! -e "$HOME/.config/weevils/env" ]; then MODE=pc REACH=''; fi
  # The installer's step titles, the only lines that leave this machine.
  TITLES=@TITLES@

  say() { printf '  weevils · %s\n' "$*"; }
  report() { curl -fsS -m 20 -o /dev/null -X POST "$BASE/r/$SID" "$@" 2>/dev/null || true; }
  event() { report --data-urlencode "event=$1" ${2:+--data-urlencode "step=$2"}; }
  fail() {
    report --data-urlencode event=failed --data-urlencode "error=$(printf '%s' "$1" | tr '\n' ' ' | cut -c1-300)"
    printf '  weevils · %s\n' "$1" >&2
    exit 1
  }

  case $OS in
    Linux | Darwin) ;;
    # Windows' own bash (Git Bash, MSYS2, Cygwin): the same install, handed to the first Linux of WSL.
    MINGW* | MSYS* | CYGWIN*)
      local d=''
      ! command -v wsl.exe >/dev/null 2>&1 || d=$(wsl.exe -l -q 2>/dev/null | tr -d '\000\r' | grep -v '^docker-desktop' | grep . | head -1 || true)
      if [ -n "$d" ]; then
        say "installing in $d (WSL)"
        MSYS_NO_PATHCONV=1 exec wsl.exe -d "$d" -- bash -lc "curl -fsSL '$BASE/install.sh' | bash -s $SID"
      fi
      if [ "$UI_LANG" = fr ]; then fail "weevils tourne sous Linux, et ce Windows n’a pas encore Linux (WSL). Le plus simple : reviens sur la page et choisis un serveur. Sinon ouvre PowerShell en administrateur, tape wsl --install, redémarre, ouvre Ubuntu une fois, puis colle à nouveau la commande."
      else fail "weevils runs in Linux, and this Windows has no Linux (WSL) yet. Simplest: go back to the page and pick a server. Or open PowerShell as administrator, type wsl --install, restart, open Ubuntu once, then paste the command again."; fi
      ;;
    *) fail "weevils runs on Linux and macOS (a VPS, a Linux PC, a Mac, or WSL2 on Windows)." ;;
  esac

  RELEASE_KEY=@RELEASEKEY@
  # verify_bundle <file> <base>: the file is the code weevils' release key signed (namespace weevils-release).
  verify_bundle() {
    local sig allowed ok=1 v want
    sig=$(mktemp) allowed=$(mktemp)
    printf 'weevils-release %s\n' "$RELEASE_KEY" >"$allowed"
    # ssh-keygen -Y came with OpenSSH 8.1.
    v=$(ssh -V 2>&1 | sed -n 's/^OpenSSH_\([0-9]*\)\.\([0-9]*\).*/\1 \2/p')
    if [ -n "$v" ] && { [ "${v% *}" -gt 8 ] || { [ "${v% *}" = 8 ] && [ "${v#* }" -ge 1 ]; }; }; then
      curl -fsS -m 30 "$2/weevils.bundle.sig" -o "$sig" 2>/dev/null &&
        ssh-keygen -Y verify -f "$allowed" -I weevils-release -n weevils-release -s "$sig" <"$1" >/dev/null 2>&1 && ok=0
    else
      want=$(curl -fsS -m 30 "$2/weevils.bundle.sha256" 2>/dev/null | cut -d' ' -f1)
      [ -n "$want" ] && [ "$want" = "$(if command -v shasum >/dev/null 2>&1; then shasum -a 256 "$1"; else openssl dgst -sha256 -r "$1"; fi | cut -d' ' -f1)" ] && ok=0
    fi
    rm -f "$sig" "$allowed"
    return $ok
  }

  # refresh_snapshot <dir>: an install from a snapshot (« weevils <rev> », get/make-bundle.sh) brought to today's, so
  # running the line again repairs an install that stopped updating, whatever stopped it (2026-12-07: a Mac a week
  # behind, its own updater too old to fix itself). What changed there is kept on a branch weevils-kept/<date>, never
  # lost; its settings and data are not in this folder. Not a snapshot (a clone of the repository): left to install.sh.
  refresh_snapshot() {
    local d=$1 b snapc kept gid=()
    snapc=$(git -C "$d" log --format='%H %P|%s' -n 300 2>/dev/null | sed -n 's/^\([0-9a-f]\{40\}\) |weevils [0-9a-f]\{7,40\}$/\1/p' | head -1)
    [ -n "$snapc" ] || return 0
    b=$(mktemp)
    if curl -fsSL "$BASE/weevils.bundle?sid=$SID" -o "$b" && verify_bundle "$b" "$BASE" && git -C "$d" fetch -q "$b" main 2>/dev/null; then
      if [ "$(git -C "$d" log -1 --format=%ct FETCH_HEAD)" -gt "$(git -C "$d" log -1 --format=%ct "$snapc")" ]; then
        [ -n "$(git -C "$d" config user.email 2>/dev/null || true)" ] || gid=(-c user.name=weevils -c user.email=weevils@localhost)
        if [ -n "$(git -C "$d" status --porcelain --untracked-files=no)" ]; then
          git -C "$d" ${gid[@]+"${gid[@]}"} commit -q -a --no-verify -m "My own changes (kept when weevils was installed again, $(date -u +%F))" >/dev/null 2>&1 || true
        fi
        if [ "$(git -C "$d" rev-parse HEAD)" != "$snapc" ]; then
          kept="weevils-kept/$(date +%Y-%m-%d-%H%M%S)"
          git -C "$d" branch -f "$kept" HEAD
          if [ "$UI_LANG" = fr ]; then say "tes propres changements de weevils sont gardés sur la branche $kept" # i18n-ignore
          else say "your own changes to weevils are kept on the branch $kept"; fi
        fi
        git -C "$d" checkout -q -B main FETCH_HEAD 2>/dev/null || true
        git -C "$d" reset -q --hard FETCH_HEAD
      fi
    elif [ "$UI_LANG" = fr ]; then say "la version du jour n'a pas pu venir : je réinstalle celle qui est déjà là" # i18n-ignore
    else say "could not bring today's weevils: installing the version already here again"; fi
    rm -f "$b"
  }

  # user_debs <command>…: Debian/Ubuntu packages for these commands, and the libraries they need that this system
  # lacks, downloaded by apt as the user (signed by the distribution, checked by apt) and unpacked under $sys/root.
  # Each command gets a small launcher in $sys/bin that points it at those libraries.
  user_debs() {
    local root=$sys/root debs=$sys/debs pkgs='' p dep libdirs='' c lib
    mkdir -p "$root" "$debs" "$sys/bin"
    # python3 with its standard library: python3-minimal alone has no json, and weevils reads JSON with it.
    for c in "$@"; do case $c in python3) pkgs="$pkgs python3-minimal libpython3-stdlib" ;; *) pkgs="$pkgs $c" ;; esac; done
    # The packages and every dependency not already installed here.
    for dep in $(apt-cache depends --recurse --no-recommends --no-suggests --no-conflicts --no-breaks --no-replaces --no-enhances $pkgs 2>/dev/null | grep '^[a-z0-9]' | sort -u); do
      dpkg -s "$dep" >/dev/null 2>&1 && continue
      (cd "$debs" && apt-get download "$dep" >/dev/null 2>&1) || true
    done
    for p in "$debs"/*.deb; do [ -f "$p" ] && dpkg-deb -x "$p" "$root"; done
    for lib in "$root"/lib/*-linux-gnu "$root"/usr/lib/*-linux-gnu; do [ -d "$lib" ] && libdirs="$libdirs${libdirs:+:}$lib"; done
    for c in "$@"; do
      [ -x "$root/usr/bin/$c" ] || continue
      local envs=''
      case $c in
        git) envs="GIT_EXEC_PATH=$root/usr/lib/git-core " ;;
        python3) envs="PYTHONHOME=$root/usr " ;;
      esac
      printf '#!/bin/sh\n# weevils: %s from your distribution, unpacked in your home folder (get/bootstrap.sh).\n%sLD_LIBRARY_PATH=%s${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH} exec %s "$@"\n' "$c" "$envs" "$libdirs" "$root/usr/bin/$c" >"$sys/bin/$c"
      chmod 755 "$sys/bin/$c"
    done
    PATH=$sys/bin:$PATH; export PATH; hash -r
  }

  # Homebrew, in the PATH or where it lives on Apple Silicon and on Intel (a new terminal may not have it yet).
  brew_bin() {
    local b
    for b in "$(command -v brew 2>/dev/null || true)" /opt/homebrew/bin/brew /usr/local/bin/brew; do
      [ -n "$b" ] && [ -x "$b" ] && { printf '%s' "$b"; return 0; }
    done
    return 1
  }
  # Its folder first in the PATH for this run: git, node, cloudflared and qrencode come from there on a Mac.
  brew_path() { local b; b=$(brew_bin) || return 1; eval "$("$b" shellenv)"; }
  brew_install() { NONINTERACTIVE=1 HOMEBREW_NO_INSTALL_CLEANUP=1 HOMEBREW_NO_ENV_HINTS=1 "$(brew_bin)" install "$@" </dev/null; }
  # On a Mac without Apple's Command Line Tools, /usr/bin/git is a stub that opens a dialog and fails; with them (or
  # Xcode), it must still run (an Xcode whose license was never accepted makes it refuse).
  git_ok() {
    local g; g=$(command -v git 2>/dev/null) || return 1
    [ "$OS" != Darwin ] || [ "$g" != /usr/bin/git ] || { xcode-select -p >/dev/null 2>&1 && git --version >/dev/null 2>&1; }
  }
  # Apple's developer tools: /usr/bin/git, clang and python3 run them from the folder xcode-select points to.
  # dev_state: none (no folder: those commands are stubs that open a dialog, never run them), ok, license (an Xcode app
  # whose license was never accepted), broken (a folder that can't run them: an Xcode moved, deleted or half installed,
  # or any other refusal). Homebrew's installer gets by with the real git inside that folder, never /usr/bin/git: it
  # installs fine there, and then git, weevils and its agents can't run.
  CLT=/Library/Developer/CommandLineTools
  dev_state() {
    local p out
    p=$(xcode-select -p 2>/dev/null) || { echo none; return; }
    out=$(xcrun git --version 2>&1) && { echo ok; return; }
    case "$p:$out" in *.app/Contents/Developer:*license*) echo license ;; *) echo broken ;; esac
  }
  # Apple's Command Line Tools without a dialog, the way Homebrew's installer brings them (sudo already allowed).
  clt_install() {
    local ph=/tmp/.com.apple.dt.CommandLineTools.installondemand.in-progress label
    sudo -n touch "$ph" 2>/dev/null || return 1
    label=$(softwareupdate -l 2>/dev/null | grep -B 1 -E 'Command Line Tools' | awk -F'*' '/^ *\*/ {print $2}' | sed -e 's/^ *Label: //' -e 's/^ *//' | tail -n1)
    [ -z "$label" ] || sudo -n softwareupdate -i "$label" >>"$log" 2>&1 || true
    sudo -n rm -f "$ph" 2>/dev/null || true
  }
  # Makes them run (sudo already allowed): an Xcode app gets its license accepted; anything else, or when that was
  # not enough, the folder becomes the Command Line Tools, installed first when they are missing.
  dev_fix() {
    local st; st=$(dev_state)
    if [ "$st" = license ]; then
      say "Xcode's license was never accepted on this Mac, and git needs it: accepting it for you"
      sudo -n xcodebuild -license accept >>"$log" 2>&1 || true
      st=$(dev_state)
    fi
    [ "$st" = license ] || [ "$st" = broken ] || return 0
    say "Apple's developer tools point to an Xcode that can't run here: switching them to the Command Line Tools"
    if ! sudo -n xcode-select --switch "$CLT" >>"$log" 2>&1; then
      say "installing Apple's Command Line Tools (git comes with them; this can take several minutes)"
      clt_install
      sudo -n xcode-select --switch "$CLT" >>"$log" 2>&1 || true
    fi
    [ "$(dev_state)" = ok ]
  }
  # Run by an agent (Claude Code, Codex: it can't type the Mac password, and a prompt would hang its shell) or with no
  # terminal at all, when the password is needed: the same line, in a Terminal window of its own on this Mac's screen,
  # where the person types it (a file made here, so no Gatekeeper warning; `open` asks macOS for no permission).
  open_terminal() { # open_terminal <what needs it> [options of this run]
    local f=$HOME/.local/share/weevils/finish-install.command why=$1 a q
    shift
    command -v open >/dev/null 2>&1 || return 1
    q=" $SID"
    for a in "$@"; do case $a in --*) q="$q $(printf '%q' "$a")" ;; esac; done
    mkdir -p "${f%/*}" || return 1
    { printf '#!/bin/bash\n# weevils: the rest of its install, in a window where you can type your Mac password.\nrm -f "$0"\n'
      printf 'curl -fsSL %q | bash -s -- --pairing-code%s\n' "$BASE/install.sh" "$q"; } >"$f" && chmod 700 "$f" || return 1
    open -a Terminal "$f" >/dev/null 2>&1 || { rm -f "$f"; return 1; }
    say "one step needs your Mac password ($why), which only you can type: a Terminal window just opened for it. Type it there; the install goes on in that window."
  }
  # The one command left to the person when it can't be done here.
  dev_hint() {
    if [ "$(dev_state)" = license ]; then echo "git can't run on this Mac yet: Xcode's license was never accepted. Run this once in this terminal (it asks for your Mac password): sudo xcodebuild -license accept   then paste the same line again."
    else echo "git can't run on this Mac yet: Apple's developer tools point to an Xcode that can't run. Run this once in this terminal: xcode-select --install   and once Apple's installer is done: sudo xcode-select --switch $CLT   then paste the same line again."; fi
  }

  # Only flags typed on this machine can authorize a Tailscale route.
  if [ -n "$route" ]; then
    [ "$link" = 1 ] && [ -z "$handle" ] && [ "$MODE" = pc ] || fail "Pick one phone address for this computer."
    link=0
  fi
  # ------------------------------------------------------------ 1. root: hand over to a regular user
  if [ "$(id -u)" = 0 ]; then
    # A Mac: Homebrew refuses to run as root, and what follows creates a Linux user.
    [ "$OS" != Darwin ] || fail "on a Mac, run this command as yourself, without sudo (weevils and Homebrew never run as root)."
    local user=${SUDO_USER:-}
    [ -n "$user" ] && [ "$user" != root ] || user=weevils
    event start
    if ! id -u "$user" >/dev/null 2>&1; then
      useradd -m -s /bin/bash "$user" || fail "could not create the user $user"
      say "user $user created"
    fi
    # A fresh VPS updates itself at boot: wait for apt's lock instead of failing on it.
    [ ! -d /etc/apt/apt.conf.d ] || printf 'DPkg::Lock::Timeout "600";\n' >/etc/apt/apt.conf.d/90weevils-lock
    if ! command -v sudo >/dev/null; then
      if command -v apt-get >/dev/null; then DEBIAN_FRONTEND=noninteractive apt-get install -y -qq sudo >/dev/null 2>&1 || { apt-get update -qq >/dev/null 2>&1; DEBIAN_FRONTEND=noninteractive apt-get install -y -qq sudo >/dev/null 2>&1; }
      elif command -v dnf >/dev/null; then dnf install -y -q sudo >/dev/null 2>&1
      fi
      command -v sudo >/dev/null || fail "sudo is missing and could not be installed"
    fi
    # weevils' agents install and configure things themselves: sudo without a password, like on a fresh VPS.
    printf '%s ALL=(ALL) NOPASSWD:ALL\n' "$user" >"/etc/sudoers.d/90-weevils-$user"
    chmod 440 "/etc/sudoers.d/90-weevils-$user"
    loginctl enable-linger "$user" >/dev/null 2>&1 || true
    # This same script again, as that user: the copy already running (written out from memory, never fetched again).
    local self a q=''
    self=$(mktemp /tmp/weevils-get.XXXXXX)
    for a in --pairing-code "$SID" ${opts[@]+"${opts[@]}"}; do q="$q $(printf '%q' "$a")"; done
    { echo 'set -euo pipefail'; declare -f _weevils_get; echo "_weevils_get$q"; } >"$self"
    chmod 644 "$self"
    exec runuser -l "$user" -c "bash $self"
  fi

  event start
  cd "$HOME"
  local log=$HOME/weevils-install.log
  # It ends with the login link: the user's alone.
  (umask 077; : >>"$log") && chmod 600 "$log"
  # A Linux computer: the system tools weevils needs (git, curl, tmux, jq, python3). One missing on Debian or Ubuntu:
  # its signed packages are fetched by apt as you (apt-get download, no root) and unpacked in your home folder
  # (~/.local/share/weevils/sys), never installed system-wide. Only where that can't work (another distribution, no
  # apt lists) the one install command is shown, and your password is asked for that command alone.
  local sys=$HOME/.local/share/weevils/sys
  if [ "$MODE" = pc ] && [ "$OS" = Linux ] && [ "$(id -u)" != 0 ]; then
    local miss='' c cmd='' ts_grant=0
    if [ -n "$route" ]; then
      command -v tailscale >/dev/null && tailscale status --json >/dev/null 2>&1 || fail "Sign in to Tailscale first or use the default weevils relay."
      local operator me
      me=$(id -un)
      operator=$(tailscale debug prefs 2>/dev/null | sed -n 's/.*"OperatorUser"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p') || fail "Could not check the Tailscale operator."
      if [ "$operator" != "$me" ]; then
        [ -z "$operator" ] || fail "Another account manages Tailscale. Use the weevils relay or run the interactive installer to change operators."
        say "This will let $me manage Tailscale. Linux may ask once now for Tailscale and missing tools."
        if ! sudo -n true 2>/dev/null; then
          [ -z "${CLAUDECODE:-}${CODEX_SANDBOX:-}${CODEX_THREAD_ID:-}" ] && { : </dev/tty; } 2>/dev/null && sudo -v </dev/tty || fail "Tailscale needs permission during installation."
          ts_grant=1
        fi
        if ! sudo -n tailscale set --operator="$me" </dev/null; then
          [ "$ts_grant" = 0 ] || sudo -k
          fail "Tailscale did not accept the operator."
        fi
      fi
    fi
    for c in git curl tmux jq python3; do command -v "$c" >/dev/null 2>&1 || miss="$miss $c"; done
    if [ -n "$miss" ] && command -v apt-get >/dev/null && command -v dpkg >/dev/null; then
      say "missing:$miss. Getting them from your system's own packages, into your home folder (no root)"
      user_debs $miss || true
      miss=''
      for c in git curl tmux jq python3; do command -v "$c" >/dev/null 2>&1 || miss="$miss $c"; done
    fi
    if [ -n "$miss" ]; then
      if command -v apt-get >/dev/null; then cmd="apt-get install -y$miss"
      elif command -v dnf >/dev/null; then cmd="dnf install -y$miss"
      elif command -v pacman >/dev/null; then cmd="pacman -S --needed --noconfirm${miss/python3/python}"
      fi
      if [ -n "$cmd" ] && command -v sudo >/dev/null; then
        if sudo -n true 2>/dev/null; then
          sudo -n env DEBIAN_FRONTEND=noninteractive $cmd >/dev/null 2>&1 || true
        elif [ "$ts_grant" = 0 ] && { : </dev/tty; } 2>/dev/null; then
          say "still missing:$miss. Installing them needs your password, for this one command:"
          say "  sudo $cmd"
          sudo env DEBIAN_FRONTEND=noninteractive $cmd </dev/tty || true
          # Done with root: nothing after this reuses the password.
          sudo -k 2>/dev/null || true
        fi
      fi
    fi
    [ "$ts_grant" = 0 ] || sudo -k
  fi
  # ------------------------------------------------------------ 2. the code
  if [ "$OS" = Darwin ]; then
    # Homebrew goes in here, before the code, rather than in the installer (which would install it with this same
    # command): its installer also brings Apple's Command Line Tools, without a dialog, and git needs them to clone.
    # One order for every Mac, and the installer then needs no password at all.
    # (Apple Silicon only: Homebrew's installer refuses Intel Macs. There, weevils' installer goes on with the tools
    # the Mac already has, or says which ones are missing.)
    # Homebrew's installer and Apple's developer tools (when git can't run) are the two things that need the Mac's
    # password: asked once here, for both, and kept only while they run.
    local need_brew=0 need_dev=0 keep=''
    ! brew_bin >/dev/null && [ "$(uname -m)" = arm64 ] && need_brew=1
    case $(dev_state) in license | broken) need_dev=1 ;; esac
    if [ "$need_brew$need_dev" != 00 ]; then
      if ! sudo -n true 2>/dev/null && { [ -n "${CLAUDECODE:-}${CODEX_SANDBOX:-}${CODEX_THREAD_ID:-}" ] || ! { : </dev/tty; } 2>/dev/null; }; then
        local why="Apple's developer tools"; [ "$need_brew" = 0 ] || why=Homebrew
        open_terminal "$why" ${opts[@]+"${opts[@]}"} && exit 0
      fi
      if ! sudo -n true 2>/dev/null && [ -z "${CLAUDECODE:-}${CODEX_SANDBOX:-}${CODEX_THREAD_ID:-}" ] && { : </dev/tty; } 2>/dev/null; then
        if [ "$need_brew" = 1 ]; then say "Homebrew is missing. Its installer needs your Mac password once (nothing shows while you type):"
        else say "git can't run on this Mac yet: Apple's developer tools need a quick fix. weevils makes it for you: type your Mac password once (nothing shows while you type):"; fi
        sudo -v </dev/tty || true
      fi
      if sudo -n true 2>/dev/null; then
        # Keeps the password valid while Apple's and Homebrew's installers run; disowned, so stopping it prints nothing.
        (while sudo -n -v 2>/dev/null; do sleep 50; done) >/dev/null 2>&1 &
        keep=$!
        disown 2>/dev/null || true
      fi
    fi
    if [ "$need_dev" = 1 ]; then
      [ -n "$keep" ] && dev_fix || { [ -z "$keep" ] || kill "$keep" 2>/dev/null || true; sudo -k 2>/dev/null || true; fail "$(dev_hint)"; }
    fi
    if [ "$need_brew" = 1 ]; then
      [ -n "$keep" ] || fail "Homebrew is missing, and installing it needs the password of an administrator of this Mac: start again and type it when the terminal asks."
      say "installing Homebrew and Apple's developer tools (this can take several minutes)"
      event step s_system
      local hb; hb=$(mktemp)
      curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh -o "$hb" || fail "could not download Homebrew's installer"
      NONINTERACTIVE=1 /bin/bash "$hb" </dev/null >>"$log" 2>&1 || true
      rm -f "$hb"
      brew_bin >/dev/null || { kill "$keep" 2>/dev/null || true; sudo -k 2>/dev/null || true; fail "Homebrew did not install (see ~/weevils-install.log)"; }
    fi
    [ -z "$keep" ] || kill "$keep" 2>/dev/null || true
    sudo -k 2>/dev/null || true
    brew_path || true
    # Homebrew without the Command Line Tools (a macOS upgrade removes them): git from Homebrew.
    git_ok || ! brew_bin >/dev/null || brew_install git >>"$log" 2>&1 || true
    if ! git_ok; then
      [ "$(uname -m)" = arm64 ] || fail "git is missing on this Intel Mac, and Homebrew no longer installs there: install Apple's developer tools (xcode-select --install), then start again."
      fail "could not install git (see ~/weevils-install.log)"
    fi
  elif ! command -v git >/dev/null; then
    sudo -n true 2>/dev/null || fail "git is missing and installing it needs sudo without a password"
    if command -v apt-get >/dev/null; then sudo -n env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq git >/dev/null 2>&1 || { sudo -n apt-get update -qq >/dev/null 2>&1; sudo -n env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq git >/dev/null 2>&1; }
    elif command -v dnf >/dev/null; then sudo -n dnf install -y -q git >/dev/null 2>&1
    elif command -v pacman >/dev/null; then sudo -n pacman -S --noconfirm git >/dev/null 2>&1
    fi
    command -v git >/dev/null || fail "could not install git"
  fi
  local dir=$HOME/weevils err
  if [ ! -d "$dir/.git" ]; then
    [ ! -e "$dir" ] || fail "$dir exists and is not a weevils clone"
    if [ "$BUNDLE" = 1 ]; then
      local b; b=$(mktemp)
      curl -fsSL "$BASE/weevils.bundle?sid=$SID" -o "$b" || fail "could not download weevils"
      # The code is signed with weevils' release key (its public half is pinned in this script): a bundle whose
      # signature does not check is refused. Where ssh-keygen can't check signatures (OpenSSH before 8.1), its
      # published SHA-256 at least.
      verify_bundle "$b" "$BASE" || { sleep 3; curl -fsSL "$BASE/weevils.bundle?sid=$SID" -o "$b" && verify_bundle "$b" "$BASE"; } || fail "the downloaded code did not match weevils' signature: nothing was installed"
      # git's own words when it fails: the real cause, never hidden.
      err=$(git clone -q -b main "$b" "$dir" 2>&1) || { rm -rf "$dir" "$b"; fail "could not unpack weevils: $(printf '%s\n' "$err" | grep . | tail -1)"; }
      rm -f "$b"
      git -C "$dir" remote set-url origin "$REPO"
    else
      err=$(git clone -q "$REPO" "$dir" 2>&1) || { rm -rf "$dir"; fail "could not download weevils from $REPO: $(printf '%s\n' "$err" | grep . | tail -1)"; }
    fi
  elif [ "$BUNDLE" = 1 ]; then
    refresh_snapshot "$dir"
  fi

  # ------------------------------------------------------------ 3. the install, its step names reported
  run_install() {
    : >"$log"
    if [ "$CODELESS" = 1 ]; then
      if [ "$UI_LANG" = fr ]; then say "j'installe weevils : quelques minutes. Tout est noté dans ~/weevils-install.log." # i18n-ignore
      else say "installing weevils: a few minutes. Everything is written to ~/weevils-install.log."; fi
    elif [ "$UI_LANG" = fr ]; then say "j'installe weevils : quelques minutes, la page suit. Tout est noté dans ~/weevils-install.log." # i18n-ignore
    else say "installing weevils: a few minutes, the page follows along. Everything is written to ~/weevils-install.log."; fi
    # The installer never asks anything; neither does git when the repository is not readable from here. Its own
    # address for the phone (--no-link there) is this script's to set up, below, with the page's handle and fallback.
    (cd "$dir" && GIT_TERMINAL_PROMPT=0 ./install.sh --agent "${route:---no-link}" --lang "$UI_LANG" "$@") >>"$log" 2>&1 &
    local pid=$! line t seen=0 total alive
    # "tail --pid" is GNU only: the new complete lines of the log are read once a second while the installer runs,
    # and one last time after it ended.
    while :; do
      alive=1
      kill -0 "$pid" 2>/dev/null || alive=0
      total=$(($(wc -l <"$log")))
      if [ "$total" -gt "$seen" ]; then
        while IFS= read -r line; do
          [[ $line =~ ^\ ([^\ ].{0,70}[^\ ])\ $ ]] || continue
          t=${BASH_REMATCH[1]}
          # Each step, on the page and in this terminal (a quiet terminal for minutes looks stuck).
          case "$TITLES" in *"|$t|"*) report --data-urlencode event=step --data-urlencode "title=$t"; say "… $t" ;; esac
        done < <(sed -n "$((seen + 1)),${total}p" "$log")
        seen=$total
      fi
      [ "$alive" = 1 ] || break
      sleep 1
    done
    wait "$pid" || true
  }
  sum() { sed -n '/^--- weevils summary ---$/,/^--- end ---$/p' "$log" | sed -n "s/^$1=//p" | tail -1; }
  check() {
    local status; status=$(sum status)
    case $status in
      ok) ;;
      needs_sudo) fail "this needs admin rights: sudo without a password for $(id -un)" ;;
      '') fail "the installer stopped before its end (see ~/weevils-install.log)" ;;
      *) fail "$(sum error)" ;;
    esac
  }

  # Agents work on their own by default (the installer's default everywhere); the person switches that in the app.
  # --no-permission-prompts still says it explicitly.
  [ "$prompts" = 1 ] || extra+=(--no-ask-permissions)
  case $MODE in
    vps) run_install --domain "$REACH" ${extra[@]+"${extra[@]}"} ;;
    url) run_install --url "$REACH" ${extra[@]+"${extra[@]}"} ;;
    *) run_install ${extra[@]+"${extra[@]}"} ;;
  esac
  check

  # ------------------------------------------------------------ 4. a computer: an HTTPS link for the phone
  # A server whose ports 80 and 443 another web server already holds (nginx, Traefik, Docker…) gets one too: the
  # installer left that server alone and installed no Caddy.
  local web; web=$(sum web_server)
  if [ "$MODE" = vps ] && [ -n "$web" ] && [ "$(sum mode)" = local ]; then
    if [ "$UI_LANG" = fr ]; then say "$web répond déjà sur les ports 80/443 ici : weevils n'y touche pas et donne à ce serveur son propre lien sécurisé" # i18n-ignore
    else say "$web already answers on ports 80/443 here: weevils leaves it alone and gives this server its own secure link instead"; fi
  fi
  if { [ "$MODE" = pc ] || [ -n "$web" ]; } && [ "$(sum mode)" = local ] && [ "$link" = 1 ]; then
    event step tunnel
    local port bin arch turl='' surl='' state=$HOME/.local/share/weevils
    port=$(sum port)
    # First choice: a stable address through the weevils relay, https://<name>.tryweevils.scarville.tech, the same after
    # every restart (server/stable-address.ts). weevils claims it and keeps one outgoing connection to the relay; a name
    # already taken gets a free one instead. The relay unreachable: the Cloudflare quick tunnel below, as before.
    surl=$(WEEVILS_PORT=$port "$dir/server/weevils-cli" address claim "$handle" 2>/dev/null </dev/null) || surl=''
    [ -n "$surl" ] || [ -z "$handle" ] || surl=$(WEEVILS_PORT=$port "$dir/server/weevils-cli" address claim '' 2>/dev/null </dev/null) || surl=''
    case $surl in https://*) ;; *) surl='' ;; esac
    if [ -n "$surl" ]; then
      for _ in $(seq 1 30); do curl -fsS -m 5 -o /dev/null "$surl/manifest.webmanifest" 2>/dev/null && break; sleep 2; done
      run_install --url "$surl" --no-update
      check
    fi
  fi
  if [ -z "${surl:-}" ] && { [ "$MODE" = pc ] || [ -n "$web" ]; } && [ "$(sum mode)" = local ] && [ "$link" = 1 ]; then
    local port bin arch turl='' state=$HOME/.local/share/weevils
    port=$(sum port)
    mkdir -p "$state/bin"
    # A Mac: cloudflared from Homebrew (there since the install), else from its release like on Linux.
    if [ "$OS" = Darwin ] && ! command -v cloudflared >/dev/null && brew_bin >/dev/null; then
      brew_install cloudflared >/dev/null 2>&1 || true
    fi
    bin=$(command -v cloudflared || echo "$state/bin/cloudflared")
    if [ ! -x "$bin" ]; then
      case $(uname -m) in x86_64 | amd64) arch=amd64 ;; aarch64 | arm64) arch=arm64 ;; armv7l) arch=arm ;; *) fail "no secure link for this processor ($(uname -m))" ;; esac
      # Cloudflare's latest release, checked against the SHA-256 GitHub publishes for that very file.
      local asset=cloudflared-linux-$arch meta tag want got f
      [ "$OS" != Darwin ] || asset=cloudflared-darwin-$arch.tgz
      meta=$(curl -fsSL -m 30 https://api.github.com/repos/cloudflare/cloudflared/releases/latest | python3 -c 'import json,sys
d=json.load(sys.stdin); a=[x for x in d.get("assets",[]) if x.get("name")==sys.argv[1]]
print(d.get("tag_name",""), (a[0].get("digest") or "") if a else "")' "$asset" 2>/dev/null) || meta=''
      tag=${meta%% *} want=${meta#* }; want=${want#sha256:}
      [ -n "$tag" ] && [ ${#want} = 64 ] || fail "could not read cloudflared's release and checksum"
      f=$state/bin/$asset
      curl -fsSL "https://github.com/cloudflare/cloudflared/releases/download/$tag/$asset" -o "$f" || fail "could not download the secure link (cloudflared)"
      got=$(if command -v shasum >/dev/null 2>&1; then shasum -a 256 "$f"; else openssl dgst -sha256 -r "$f"; fi | cut -d' ' -f1)
      [ "$got" = "$want" ] || { rm -f "$f"; fail "cloudflared did not match its published checksum: not installed"; }
      if [ "$OS" = Darwin ]; then
        # The macOS release is an archive that holds the one binary, "cloudflared".
        tar -xzf "$f" -C "$state" cloudflared && mv -f "$state/cloudflared" "$bin.tmp" || fail "could not unpack the secure link (cloudflared)"
        rm -f "$f"
      else
        mv -f "$f" "$bin.tmp"
      fi
      chmod 755 "$bin.tmp" && mv -f "$bin.tmp" "$bin"
    fi
    local tlog=$state/link.log kept=''
    : >"$tlog"
    if [ "$OS" = Darwin ]; then
      # A Mac: a launchd agent of the session opened on its screen, started at every login and restarted if it stops.
      local label=com.github.sc4rville.weevils-link dom plist
      dom=gui/$(id -u)
      plist=$HOME/Library/LaunchAgents/$label.plist
      xml() { printf '%s' "$1" | sed -e 's/&/\&amp;/g' -e 's/</\&lt;/g' -e 's/>/\&gt;/g'; }
      # An earlier link is stopped first: the agent (bootout returns before the job is gone, so wait for that), and a
      # background one left by a run without a session.
      launchctl bootout "$dom/$label" >/dev/null 2>&1 || true
      for _ in $(seq 1 30); do launchctl print "$dom/$label" >/dev/null 2>&1 || break; sleep 0.5; done
      pkill -u "$(id -u)" -f "cloudflared tunnel --no-autoupdate --url http://127.0.0.1:$port" 2>/dev/null || true
      if launchctl print "$dom" >/dev/null 2>&1; then
        mkdir -p "$HOME/Library/LaunchAgents"
        cat >"$plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<!-- weevils, HTTPS link for the phone: a Cloudflare quick tunnel to 127.0.0.1:$port. Written by the setup page's install. -->
<plist version="1.0">
<dict>
  <key>Label</key><string>$label</string>
  <key>ProgramArguments</key>
  <array>
    <string>$(xml "$bin")</string>
    <string>tunnel</string>
    <string>--no-autoupdate</string>
    <string>--url</string>
    <string>http://127.0.0.1:$port</string>
  </array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>5</integer>
  <key>StandardOutPath</key><string>$(xml "$tlog")</string>
  <key>StandardErrorPath</key><string>$(xml "$tlog")</string>
</dict>
</plist>
EOF
        launchctl enable "$dom/$label" >/dev/null 2>&1 || true
        if launchctl bootstrap "$dom" "$plist" >/dev/null 2>&1; then kept=launchd; fi
      fi
      # No session on the Mac's screen (SSH only), or launchd refused: no file left behind, a plain background process.
      [ -n "$kept" ] || rm -f "$plist"
    elif systemctl --user show-environment >/dev/null 2>&1; then
      kept=systemd
      mkdir -p "$HOME/.config/systemd/user"
      cat >"$HOME/.config/systemd/user/weevils-link.service" <<EOF
[Unit]
Description=weevils — HTTPS link for the phone (Cloudflare quick tunnel to 127.0.0.1:$port)
After=network-online.target weevilsd.service

[Service]
ExecStart=/bin/sh -c 'exec "$bin" tunnel --no-autoupdate --url http://127.0.0.1:$port >>"$tlog" 2>&1'
Restart=always
RestartSec=5

[Install]
WantedBy=default.target
EOF
      systemctl --user daemon-reload
      systemctl --user enable weevils-link >/dev/null 2>&1 || true
      systemctl --user restart weevils-link
    fi
    if [ -z "$kept" ]; then
      # No service manager to keep it up: a plain background process, until the computer restarts.
      pkill -u "$(id -u)" -f "cloudflared tunnel --no-autoupdate --url http://127.0.0.1:$port" 2>/dev/null || true
      nohup "$bin" tunnel --no-autoupdate --url "http://127.0.0.1:$port" >>"$tlog" 2>&1 </dev/null &
    fi
    for _ in $(seq 1 60); do
      turl=$(grep -o 'https://[a-z0-9]*-[a-z0-9-]*\.trycloudflare\.com' "$tlog" | tail -1 || true)
      [ -z "$turl" ] || break
      sleep 1
    done
    [ -n "$turl" ] || fail "the secure link did not come up (see $tlog)"
    # Wait until the link answers, then tell weevils its public address.
    for _ in $(seq 1 30); do curl -fsS -m 5 -o /dev/null "$turl/manifest.webmanifest" 2>/dev/null && break; sleep 2; done
    run_install --url "$turl" --no-update
    check
  fi

  # ------------------------------------------------------------ 5. done: the address, sealed for the page
  # The phone's QR code in this terminal: qrencode when it is there, else the setup page's own generator
  # (get/qrcode.js, in the code just installed) run by weevils' node. Black on white whatever the terminal's colours
  # (a phone's camera reads dark modules on light), two lines of modules per line of text.
  qr_here() {
    local n
    if command -v qrencode >/dev/null 2>&1; then qrencode -t ANSIUTF8 -m 2 "$1" | sed 's/^/  /' || true; return 0; fi
    n=$(wv_node) && [ -f "$dir/get/qrcode.js" ] || return 0
    # Read as a plain script (the repository's package.json makes its .js files ES modules, where it exports nothing).
    WV_LINK=$1 "$n" -e 'const q = new Function(require("node:fs").readFileSync(process.argv[1], "utf8") + "\nreturn qrcode")()(0, "L")
      q.addData(process.env.WV_LINK); q.make()
      const n = q.getModuleCount(), m = 2, dark = (r, c) => r >= 0 && c >= 0 && r < n && c < n && q.isDark(r, c)
      let out = ""
      for (let r = -m; r < n + m; r += 2) {
        let line = ""
        for (let c = -m; c < n + m; c++) { const t = dark(r, c), b = dark(r + 1, c); line += t && b ? "\u2588" : t ? "\u2580" : b ? "\u2584" : " " }
        out += "  \x1b[30;107m" + line + "\x1b[0m\n"
      }
      process.stdout.write(out + "\n")' "$dir/get/qrcode.js" 2>/dev/null || true
  }
  # weevils in this computer's browser, at http://127.0.0.1: a browser of this same user signs in there without the
  # code (server/index.ts, localClaim). Not over SSH, nor without a screen (a server, a Linux with no desktop).
  open_here() {
    local u="http://127.0.0.1:$1/"
    [ -n "$1" ] && [ -z "${SSH_CONNECTION:-}${SSH_TTY:-}" ] || return 1
    if [ "$OS" = Darwin ]; then open "$u" >/dev/null 2>&1
    elif [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ] && command -v xdg-open >/dev/null 2>&1; then (xdg-open "$u" >/dev/null 2>&1 &)
    else return 1; fi
  }
  # RSA-OAEP with SHA-256, what the page's key opens (WebCrypto), as base64 on one line. The link goes in on stdin,
  # never as an argument. Two ways to the same result: openssl, and Node (the installer made sure it is there).
  seal_openssl() {
    local key out
    key=$(mktemp)
    out=$(printf '%s' "$PUB" | openssl base64 -d -A >"$key" 2>/dev/null && openssl pkeyutl -encrypt -pubin -keyform DER -inkey "$key" \
      -pkeyopt rsa_padding_mode:oaep -pkeyopt rsa_oaep_md:sha256 -pkeyopt rsa_mgf1_md:sha256 2>/dev/null | openssl base64 -A 2>/dev/null) || out=''
    rm -f "$key"
    printf '%s' "$out"
  }
  # weevils' own node (service.conf: on a Mac, its pinned build, kept out of the PATH), else the PATH's.
  wv_node() {
    local n
    n=$( [ -f "$HOME/.config/weevils/service.conf" ] && . "$HOME/.config/weevils/service.conf" 2>/dev/null; printf '%s' "${WEEVILS_NODE:-}") || n=''
    [ -n "$n" ] && [ -x "$n" ] || n=$(command -v node 2>/dev/null) || return 1
    printf '%s' "$n"
  }
  seal_node() {
    local n; n=$(wv_node) || return 0
    WV_PUB=$PUB "$n" -e 'const c = require("node:crypto")
      const key = c.createPublicKey({ key: Buffer.from(process.env.WV_PUB, "base64"), format: "der", type: "spki" })
      const link = require("node:fs").readFileSync(0)
      process.stdout.write(c.publicEncrypt({ key, padding: c.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" }, link).toString("base64"))' 2>/dev/null || true
  }
  local url link mode ready enc='' how order='openssl node' cur=''
  # The login link is in a file of the user's alone (the installer's log never holds the access code).
  url=$(sum url) mode=$(sum mode) ready=$(sum ready)
  link=$(cat "$(sum link_file)" 2>/dev/null || true)
  # The key of the page following this setup now: another page may have taken it over (« continue on this one »,
  # after the first one was closed). Public; the one this script came with when the service doesn't answer.
  [ "$CODELESS" = 1 ] || cur=$(curl -fsS -m 10 "$BASE/k/$SID" 2>/dev/null || true)
  if [ "${#cur}" -ge 200 ] && [ -z "$(printf '%s' "$cur" | tr -d 'A-Za-z0-9+/=')" ]; then PUB=$cur; fi
  # The second is tried when the first is missing, fails or gives nothing. A Mac starts with Node: the openssl that
  # macOS ships is LibreSSL, which may not know these options. Neither works: the install still ends, the link is
  # shown here (a way that stops before reading the link breaks the pipe: that is not an error either).
  [ "$OS" != Darwin ] || order='node openssl'
  # Nothing to seal for the line with no code: no page waits for the link.
  [ -z "$PUB" ] || for how in $order; do
    [ "${#enc}" -ge 100 ] || enc=$(printf '%s' "$link" | "seal_$how") || true
  done
  [ "${#enc}" -ge 100 ] || enc=''
  # The version installed, for the setup page's register of installs: the snapshot's revision (its commit says
  # « weevils <rev> »), else the clone's.
  local version
  version=$(git -C "$dir" log -1 --format=%s 2>/dev/null | sed -n 's/^weevils \([0-9a-f]\{7,40\}\)$/\1/p' || true)
  [ -n "$version" ] || version=$(git -C "$dir" rev-parse --short HEAD 2>/dev/null || true)
  # The first login on this weevils tells the setup page, once, so it stops keeping the link (server/index.ts reads
  # this file, posts « claimed » to it, and deletes it). Nothing else ever goes back to the setup page.
  { mkdir -p "$HOME/.local/share/weevils" && printf '%s/r/%s\n' "$BASE" "$SID" >"$HOME/.local/share/weevils/get-claim" && chmod 600 "$HOME/.local/share/weevils/get-claim"; } 2>/dev/null || true
  report --data-urlencode event=done --data-urlencode "url=$url" --data-urlencode "mode=$mode" \
    --data-urlencode "ready=$ready" --data-urlencode "sealed=$enc" --data-urlencode "version=$version"
  echo
  if [ "$CODELESS" = 1 ]; then
    # The line with no code: nobody's page follows this install. The phone's link and its QR code are here, and
    # weevils opens in this computer's browser, where weevboss welcomes the person (and offers the phone again).
    if [ "$mode" = local ]; then
      # --no-link (or no way out to the relay): weevils works on this computer. The phone comes later, privately.
      if [ "$UI_LANG" = fr ]; then say "weevils est installé ✓ Ouvre ce lien sur cet ordinateur (il te connecte, garde-le pour toi) :" # i18n-ignore
      else say "weevils is installed ✓ Open this link on this computer (it logs you in, keep it to yourself):"; fi
      printf '\n  %s\n\n' "$link"
    else
      if [ "$UI_LANG" = fr ]; then say "weevils est installé ✓ Sur ton téléphone, scanne ce QR code ou ouvre ce lien (il te connecte : garde-le pour toi, comme un mot de passe) :" # i18n-ignore
      else say "weevils is installed ✓ On your phone, scan this QR code or open this link (it logs you in: keep it to yourself, like a password):"; fi
      printf '\n  %s\n\n' "$link"
      qr_here "$link"
    fi
    if [ "$MODE" = pc ] && open_here "$(sum port)"; then
      if [ "$UI_LANG" = fr ]; then say "weevils vient de s'ouvrir dans le navigateur de cet ordinateur : weevboss t'y attend." # i18n-ignore
      else say "weevils just opened in this computer's browser: weevboss is waiting for you there."; fi
    fi
  # The end: one clear sentence, back to the page (it shows the QR code for the phone), the link as well.
  elif [ -n "$enc" ]; then
    if [ "$UI_LANG" = fr ]; then say "C'est bon ✓ Retourne sur la page weevils : ton téléphone s'y connecte en un geste." # i18n-ignore
    else say "All set ✓ Head back to the weevils page: your phone connects from there in one tap."; fi
  else
    if [ "$UI_LANG" = fr ]; then say "C'est bon ✓ Ton lien de connexion est dans $(sum link_file) (la page n'a pas pu le recevoir)." # i18n-ignore
    else say "All set ✓ Your login link is in $(sum link_file) (the page could not receive it)."; fi
  fi
  if [ "$CODELESS" = 1 ]; then
    : # its link and QR code: said just above
  elif [ "$MODE" = pc ] && [ "$mode" = local ]; then
    # --no-link (or no way out to the relay): the link works on this computer. The phone comes later, privately.
    if [ "$UI_LANG" = fr ]; then say "ouvre ce lien sur cet ordinateur (il te connecte, garde-le pour toi) :" # i18n-ignore
    else say "open this link on this computer (it logs you in, keep it to yourself):"; fi
    printf '\n  %s\n\n' "$link"
  elif [ "$MODE" = pc ]; then
    if [ "$UI_LANG" = fr ]; then say "ou ouvre ce lien sur ton téléphone (il te connecte, garde-le pour toi) :" # i18n-ignore
    else say "or open this link on your phone (it logs you in, keep it to yourself):"; fi
    printf '\n  %s\n\n' "$link"
    ! command -v qrencode >/dev/null || qrencode -t ANSIUTF8 -m 2 "$link" | sed 's/^/  /' || true
  fi
}
_weevils_get "$@"
WEEVILS_BASH
# An Apple Silicon Mac whose terminal runs under Rosetta: the script runs as the Mac really is (native arm64), or it
# would fetch Intel builds and meet Homebrew's Intel refusal (sysctl.proc_translated=1 means translated).
if [ "$(uname -s)" = Darwin ] && [ "$(sysctl -n sysctl.proc_translated 2>/dev/null)" = 1 ] && /usr/bin/arch -arm64 /usr/bin/true 2>/dev/null; then
  exec /usr/bin/arch -arm64 /bin/bash "$_wv" "$@"
fi
exec bash "$_wv" "$@"
