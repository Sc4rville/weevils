#!/usr/bin/env bash
# The public line on blank Linux machines, then what happens after (test/lifecycle/after-install.sh): Docker
# containers on this machine, each a fresh server with a regular sudo user, nothing of weevils' needs installed.
#
#   test/lifecycle/linux-public-line.sh [variant…]      (none: all of them)
#     ubuntu-release   ubuntu:24.04 with systemd: the REAL released line, curl -fsSL https://tryweevils.scarville.tech | sh -s -- --no-link
#     ubuntu-commit    ubuntu:24.04 with systemd: this commit's code, through a local setup service (get-local.mjs)
#     debian-commit    debian:12 with systemd: the same
#     plain-commit     ubuntu:24.04 without systemd, the line pasted as root (it hands over to a user it creates)
#
#   OUT=<dir>          the evidence (default ~/wvlc/linux-<date>): linux.json, linux.md, one folder per machine
#   JOBS=2             machines at a time        LIMIT_MIN=60   hard limit for the whole run, cleanup included
#   KEEP=1             keep containers, networks and images for a look (otherwise always removed, even on failure)
#   STUB_CLAUDE=0      install the real Claude Code (default: a stub, as test/docker/run.sh does: a big download)
#   WVLC_CPUS=2        CPUs each machine may use (a good neighbour on a shared host)
#
# Each machine: the line (exit code, the installer's status=ok), the service answers, the app (onboarding) answers,
# weevils runs on its own Node.js; a commit machine then gets a newer version published (so updates really move);
# then after-install.sh inside it. Results: <out>/linux.json, one entry per machine × step ({platform, arch,
# startedAt, endedAt, steps:[{container, id, title, result, seconds, detail}], totals}), and <out>/linux.md.
# Commit machines install HEAD (commit first); the test scripts themselves come from the working tree.
# The access code and the login link never reach the evidence (masked).
# On a busy machine, queue the whole run once rather than its parts (a part waiting in a queue would count against
# its own bound): weevils-heavy --here -- test/lifecycle/linux-public-line.sh (--here: the containers are on this machine).
set -uo pipefail
root=${WVLC_ROOT:-$(git -C "$(dirname "$0")" rev-parse --show-toplevel)}
here=${WVLC_HERE:-$root/test/lifecycle}
# shellcheck source=test/lifecycle/lib.sh
. "$here/lib.sh"

variants=("$@")
[ ${#variants[@]} -gt 0 ] || variants=(ubuntu-release ubuntu-commit debian-commit plain-commit)
for v in "${variants[@]}"; do
  case $v in ubuntu-release | ubuntu-commit | debian-commit | plain-commit) ;; *) echo "unknown variant: $v (ubuntu-release ubuntu-commit debian-commit plain-commit)" >&2; exit 2 ;; esac
done
out=${OUT:-$HOME/wvlc/linux-$(date +%Y%m%d-%H%M%S)}
mkdir -p "$out"
out=$(cd "$out" && pwd)
work=$out/.work
# The run goes on from a copy of these scripts: bash reads a script as it runs, and an edit meanwhile would break it.
if [ -z "${WVLC_HERE:-}" ]; then
  mkdir -p "$work" && rm -rf "$work/scripts" && cp -R "$here" "$work/scripts" &&
    OUT=$out WVLC_ROOT=$root WVLC_HERE=$work/scripts exec bash "$work/scripts/linux-public-line.sh" "${variants[@]}"
fi
tag=wvlc$$
jobs=${JOBS:-2}
deadline=$(($(date +%s) + ${LIMIT_MIN:-60} * 60 - 120))
release_base=${WVLC_RELEASE_BASE:-https://tryweevils.scarville.tech}
local_base=http://wvlc-get:8080
left() { echo $((deadline - $(date +%s))); }

cleanup() {
  trap - EXIT INT TERM
  # Whatever still runs (a machine's steps) stops first.
  local p
  for p in $(jobs -p); do kill -TERM -- "-$p" 2>/dev/null || kill -TERM "$p" 2>/dev/null; done
  if [ "${KEEP:-0}" = 1 ]; then
    echo "kept: $(docker ps -a --filter "label=wvlc=$tag" --format '{{.Names}}' | tr '\n' ' ')"
  else
    docker ps -aq --filter "label=wvlc=$tag" | xargs -r docker rm -f >/dev/null 2>&1
    docker network ls -q --filter "label=wvlc=$tag" | xargs -r docker network rm >/dev/null 2>&1
    docker images -q --filter "label=wvlc=$tag" | sort -u | xargs -r docker image rm -f >/dev/null 2>&1
  fi
  rm -rf "$work"
}
trap cleanup EXIT
trap 'exit 130' INT TERM
mkdir -p "$work"
docker info >/dev/null 2>&1 || { echo "Docker is required" >&2; exit 2; }
command -v node >/dev/null || { echo "node is required on this machine (to merge the results)" >&2; exit 2; }
echo "evidence: $out"

# ---------------------------------------------------------------- images (blank machines, and the setup service's box)
lc_init "$out/host" driver
# shellcheck disable=SC2254  # a glob on purpose: need '*-commit'
need() { local v; for v in "${variants[@]}"; do case $v in $1) return 0 ;; esac; done; return 1; }
# build <image> <dockerfile on stdin>
build() { docker build -q --label "wvlc=$tag" -t "$1" -f - "$root/test/docker" >/dev/null; }
curl_layer='RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends curl ca-certificates && rm -rf /var/lib/apt/lists/*'
# The blank systemd server of test/docker/run.sh, plus curl: the line is pasted with it.
b_ubuntu() { { cat "$root/test/docker/systemd.Dockerfile"; echo "$curl_layer"; } | build "weevils-lc-ubuntu:$tag" && lc_pass "test/docker/systemd.Dockerfile + curl" || lc_fail "docker build failed"; }
b_debian() { { sed 's#^FROM ubuntu:24.04#FROM debian:12#' "$root/test/docker/systemd.Dockerfile"; echo "$curl_layer"; } | build "weevils-lc-debian:$tag" && lc_pass "test/docker/systemd.Dockerfile on debian:12 + curl" || lc_fail "docker build failed"; }
b_plain() { printf 'FROM ubuntu:24.04\n%s\nCMD ["sleep", "infinity"]\n' "$curl_layer" | build "weevils-lc-plain:$tag" && lc_pass "ubuntu:24.04 + curl, no systemd" || lc_fail "docker build failed"; }
b_get() { printf 'FROM node:22-slim\nRUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends git openssh-client python3 ca-certificates && rm -rf /var/lib/apt/lists/*\n' | build "weevils-lc-get:$tag" && lc_pass "node:22-slim + git, ssh-keygen, python3" || lc_fail "docker build failed"; }
need 'ubuntu-*' && lc_step image-ubuntu "blank ubuntu:24.04 server image" 900 b_ubuntu
need debian-commit && lc_step image-debian "blank debian:12 server image" 900 b_debian
need plain-commit && lc_step image-plain "blank ubuntu:24.04 image without systemd" 900 b_plain
need '*-commit' && lc_step image-get "the local setup service's box" 900 b_get

# The scripts a Mac runs, parsed by its bash (3.2): one that does not parse never runs there at all (2026-12-07: the
# updater did not parse, and no Mac had updated since 12-05). A syntax check only; the Mac CI runs them for real.
b_bash32() {
  local f bad=''
  for f in install.sh get/bootstrap.sh server/install.sh server/weevils-update server/weevils-service server/weevilsd server/weevils-cli server/wv server/tmux-guard server/join.sh server/bring.sh test/lifecycle/after-install.sh test/lifecycle/lib.sh; do
    [ -f "$root/$f" ] || continue
    docker run --rm --network none -v "$root/$f:/s:ro" bash:3.2 bash -n /s >"$LC_TMP/b32.err" 2>&1 || bad="$bad $f: $(head -1 "$LC_TMP/b32.err" | sed 's#^/s: ##');"
  done
  if [ -z "$bad" ]; then lc_pass "every script a Mac runs parses under bash 3.2"; else lc_fail "does not parse under macOS's bash 3.2:$bad"; fi
}
lc_step bash32 "the Mac's bash 3.2 parses the scripts it runs" 300 b_bash32

# This commit for the local setup service: HEAD's code, the test scripts of the working tree.
if need '*-commit'; then
  git init -q "$work/src"
  git -C "$work/src" fetch -q --depth 1 "file://$root" HEAD && git -C "$work/src" checkout -q -b main FETCH_HEAD
  rm -rf "$work/src/test/lifecycle" && cp -R "$here" "$work/src/test/lifecycle"
  echo "commit machines install $(git -C "$root" log -1 --format='%h %s' | cut -c1-80)"
fi

# ---------------------------------------------------------------- one machine
variant() {
  local name=$1 kind=${1%-*} src=${1#*-} c=wvlc-$1-$tag h=wvlc-get-$1-$tag net=wvlc-$1-$tag u=test base
  local ev=$out/$1
  lc_init "$ev" driver
  [ "$kind" != plain ] || u=weevils
  [ "$src" = release ] && base=$release_base || base=$local_base
  local hm=/home/$u
  docker network create --label "wvlc=$tag" "$net" >/dev/null
  in_c() { docker exec "$c" bash -c "$1"; }
  # as_u: the runtime folder of that user's systemd (docker exec opens no login session).
  as_u() { docker exec -u "$u" -w "$hm" "$c" bash -c "export XDG_RUNTIME_DIR=/run/user/\$(id -u) PATH=\$HOME/.local/bin:\$HOME/.local/share/weevils/sys/bin:\$PATH; $1"; }

  s_machine() {
    if [ "$kind" = plain ]; then
      docker run -d --name "$c" --hostname lcbox --network "$net" --label "wvlc=$tag" --cpus "${WVLC_CPUS:-2}" "weevils-lc-plain:$tag" >/dev/null || { lc_fail "docker run failed"; return; }
    else
      docker run -d --name "$c" --hostname lcbox --network "$net" --label "wvlc=$tag" --cpus "${WVLC_CPUS:-2}" --privileged --cgroupns=private --tmpfs /run --tmpfs /run/lock "weevils-lc-$kind:$tag" >/dev/null || { lc_fail "docker run failed"; return; }
      docker exec "$c" systemctl is-system-running --wait >/dev/null 2>&1 || true
    fi
    # Claude Code: a stub unless asked (as in test/docker/run.sh); not signed in either way.
    [ "${STUB_CLAUDE:-1}" = 0 ] || in_c 'printf "#!/bin/sh\necho \"2.0.0 (Claude Code)\"\n" >/usr/local/bin/claude && chmod 755 /usr/local/bin/claude'
    # The test scripts, for after-install.sh (readable by the user the install belongs to).
    docker cp "$here" "$c:/opt/wvlc" >/dev/null && in_c 'chmod -R a+rX /opt/wvlc'
    in_c '! command -v node && ! command -v git && ! command -v tmux' >/dev/null && lc_pass "$(in_c '. /etc/os-release; echo "$PRETTY_NAME"'), $( [ "$kind" = plain ] && echo 'no systemd, line pasted as root' || echo "systemd, user $u with sudo"); no node, git, tmux" ||
      lc_fail "the machine is not blank (node, git or tmux already there)"
  }
  s_service_box() {
    docker create --name "$h" --network "$net" --network-alias wvlc-get --label "wvlc=$tag" "weevils-lc-get:$tag" \
      node /src/test/lifecycle/get-local.mjs serve /work /src 0.0.0.0 8080 "$local_base" >/dev/null || { lc_fail "docker create failed"; return; }
    docker cp "$work/src" "$h:/src" >/dev/null && docker start "$h" >/dev/null || { lc_fail "could not start it"; return; }
    local n=0 l=''
    while [ "$n" -lt 300 ]; do
      l=$(docker logs "$h" 2>&1 | grep -m1 "^$local_base [0-9a-f]\{40\}$" || true)
      [ -n "$l" ] && break
      docker ps -q --filter "name=^$h\$" | grep -q . || break
      sleep 1; n=$((n + 1))
    done
    if [ -n "$l" ] && in_c "curl -fsSL -A curl/8 $local_base | head -1 | grep -q '^#!/bin/sh'"; then lc_pass "serves ${l##* } (HEAD + a throwaway release key) at $local_base"
    else lc_fail "the local setup service did not start: $(docker logs "$h" 2>&1 | tail -3 | tr '\n' ' ')"; fi
  }
  s_line() {
    local rc st
    echo "\$ curl -fsSL $base | sh -s -- --no-link   (as $( [ "$kind" = plain ] && echo root || echo "$u"))"
    if [ "$kind" = plain ]; then
      docker exec -w /root "$c" sh -c "curl -fsSL '$base' | sh -s -- --no-link" >"$LC_TMP/line.out" 2>&1
    else
      docker exec -u "$u" -w "$hm" "$c" sh -c "curl -fsSL '$base' | sh -s -- --no-link" >"$LC_TMP/line.out" 2>&1
    fi
    rc=$?
    LC_SECRET=$(docker exec "$c" cat "$hm/.config/weevils/secret" 2>/dev/null || true)
    lc_mask <"$LC_TMP/line.out" >"$ev/line.log"
    docker exec "$c" cat "$hm/weevils-install.log" 2>/dev/null | lc_mask >"$ev/weevils-install.log"
    tail -15 "$ev/line.log"
    st=$(sed -n '/^--- weevils summary ---$/,/^--- end ---$/p' "$ev/weevils-install.log" | sed -n 's/^status=//p' | tail -1)
    if [ "$rc" != 0 ]; then lc_fail "the line ended with code $rc: $(grep . "$ev/line.log" | tail -2 | tr '\n' ' ')"
    elif [ "$st" != ok ]; then lc_fail "the installer's summary says status=${st:-nothing}"
    else lc_pass "exit 0, status=ok; $(sed -n '/^--- weevils summary ---$/,/^--- end ---$/p' "$ev/weevils-install.log" | grep -E '^(mode|service|ready|os)=' | tr '\n' ' ')"; fi
  }
  s_service() {
    if as_u 'for i in $(seq 120); do curl -sf -m 3 -o /dev/null http://127.0.0.1:4179/api/me && exit 0; sleep 1; done; exit 1'; then
      lc_pass "weevilsd answers on 4179; $(as_u 'weevils-service status 2>&1 | head -1'), mode $(as_u 'weevils-service mode 2>&1')"
    else lc_fail "weevilsd does not answer on 4179 within 2 min: $(as_u 'weevils-service status 2>&1 | head -2' | tr '\n' ' ')"; fi
  }
  s_restart() {
    # A weevilsd that crashes a few times in a row must keep being restarted (systemd's start limit would stop it).
    local sh
    sh=$(as_u 'systemctl --user show weevilsd -p Restart -p StartLimitIntervalUSec 2>&1' | tr '\n' ' ')
    case $sh in
      *Restart=always*StartLimitIntervalUSec=0\ * | *StartLimitIntervalUSec=0\ *Restart=always*) lc_pass "$sh" ;;
      *) lc_fail "weevilsd would stop for good after 5 quick crashes (systemd's start limit): $sh" ;;
    esac
  }
  s_onboarding() {
    local me
    me=$(as_u 'curl -sf -m 10 -H @$HOME/.local/share/weevils/local-token http://127.0.0.1:4179/api/me' 2>/dev/null)
    if ! as_u 'curl -sf -m 10 http://127.0.0.1:4179/ | grep -qi "<div id=\"root\""'; then lc_fail "the app is not served on 4179"
    elif ! printf '%s' "$me" | grep -q '"authed":true'; then lc_fail "/api/me does not trust this machine's own commands: $(printf '%s' "$me" | cut -c1-120)"
    else lc_pass "the app (its onboarding) is served, /api/me signed in with the local token"; fi
  }
  s_node() {
    local n
    n=$(as_u '. /opt/wvlc/lib.sh; lc_server_node')
    case $n in
      "$hm/.local/share/weevils/node/"*) lc_pass "the server runs on ~${n#"$hm"} ($(as_u "$n -v"))" ;;
      '') lc_fail "no weevils server process" ;;
      *) lc_fail "the server runs on $n, not on weevils' own Node.js" ;;
    esac
  }
  s_newer() {
    # Updates come from the local service from now on (the timer's too), and it hands out a newer version.
    # The edge channel: the one a self-hosted setup service serves (next's snapshot, signed by it); stable comes from
    # GitHub releases, which this service is not.
    as_u "printf 'WEEVILS_UPDATE_URL=%s\nWEEVILS_CHANNEL=edge\n' $local_base >>\$HOME/.config/weevils/env" || { lc_fail "could not point updates at the local service"; return; }
    local r
    r=$(docker exec "$h" node /src/test/lifecycle/get-local.mjs publish /work /src 2>&1 | tail -1)
    case $r in [0-9a-f]*) lc_pass "version ${r:0:7} out (an empty commit on top of the installed one)" ;; *) lc_fail "could not publish a newer version: $r" ;; esac
  }

  echo "== $name: $( [ "$src" = release ] && echo "the released line ($base)" || echo "this commit, through a local setup service") =="
  lc_step machine "a blank machine" 300 s_machine
  [ "$src" = release ] || lc_step setup-service "the local setup service" 400 s_service_box
  lc_step line "the public line" 1800 s_line
  # shellcheck disable=SC2034  # read by lc_mask (lib.sh)
  LC_SECRET=$(docker exec "$c" cat "$hm/.config/weevils/secret" 2>/dev/null || true)
  lc_step service "the service answers" 180 s_service
  [ "$kind" = plain ] || lc_step restart "weevilsd restarts after any number of crashes" 30 s_restart
  lc_step onboarding "the app (onboarding) answers" 60 s_onboarding
  lc_step node "its own Node.js" 60 s_node
  [ "$src" = release ] || lc_step newer "a newer version published" 300 s_newer

  # after-install.sh inside, with what is left of the time (its own steps, its own results).
  local rem=$(($(left) - 60)) env=(-e "WVCI_OUT=$hm/wvlc-out" -e "WVLC_BASE=$base")
  [ "$src" = release ] || env+=(-e "WEEVILS_UPDATE_URL=$local_base")
  if ! grep -q '"id":"service","title":"[^"]*","result":"pass"' "$LC_STEPS"; then
    echo "-- after-install.sh not run: no service to work on"
  elif [ "$rem" -gt 120 ]; then
    echo "-- after-install.sh ($rem s left)"
    lc_bounded "$rem" "$ev/after-install.out" docker exec -u "$u" -w "$hm" "${env[@]}" "$c" bash /opt/wvlc/after-install.sh
    [ $? != 124 ] || echo "after-install.sh stopped at the time limit" >>"$ev/after-install.out"
    lc_mask <"$ev/after-install.out" >"$ev/after-install.log" && rm -f "$ev/after-install.out"
    # A fresh copy each time: into a folder that already exists, docker cp nests it (wvlc-out inside lifecycle) and the
    # merged table would read the previous run's results (seen 2026-12-07, an evidence folder used twice).
    rm -rf "$ev/lifecycle"
    docker cp "$c:$hm/wvlc-out" "$ev/lifecycle" >/dev/null 2>&1 || true
  fi
  # What the machine says about itself, masked: its install, update and service logs.
  local f
  for f in .local/share/weevils/update.log .local/share/weevils/update-install.log .local/share/weevils/weevilsd.log weevils-install.log; do
    docker exec "$c" cat "$hm/$f" 2>/dev/null | lc_mask >"$ev/final-$(basename "$f")" || true
    [ -s "$ev/final-$(basename "$f")" ] || rm -f "$ev/final-$(basename "$f")"
  done
  lc_finish
}

# ---------------------------------------------------------------- the machines, JOBS at a time, within the limit
pids=() names=()
pending=("${variants[@]}")
while [ ${#pending[@]} -gt 0 ] || [ ${#pids[@]} -gt 0 ]; do
  np=() nn=()
  for i in "${!pids[@]}"; do
    if kill -0 "${pids[$i]}" 2>/dev/null; then np+=("${pids[$i]}"); nn+=("${names[$i]}"); else wait "${pids[$i]}" 2>/dev/null; echo "== ${names[$i]} done"; fi
  done
  pids=(${np[@]+"${np[@]}"}) names=(${nn[@]+"${nn[@]}"})
  while [ ${#pending[@]} -gt 0 ] && [ ${#pids[@]} -lt "$jobs" ] && [ "$(left)" -gt 600 ]; do
    mkdir -p "$out/${pending[0]}"
    set -m
    variant "${pending[0]}" >"$out/${pending[0]}/run.log" 2>&1 &
    pids+=("$!") names+=("${pending[0]}")
    set +m
    echo "== ${pending[0]} started (log: $out/${pending[0]}/run.log)"
    pending=("${pending[@]:1}")
  done
  # Too little time left to start a machine, or the limit reached: what runs stops, the rest is said blocked.
  if [ ${#pending[@]} -gt 0 ] && [ ${#pids[@]} = 0 ] && [ "$(left)" -le 600 ]; then
    for v in "${pending[@]}"; do echo "== $v not started: too little time left"; done
    pending=()
  fi
  if [ "$(left)" -le 0 ]; then
    for i in "${!pids[@]}"; do kill -TERM -- "-${pids[$i]}" 2>/dev/null; echo "== ${names[$i]} stopped at the time limit"; done
    sleep 3
    break
  fi
  sleep 5
done

# ---------------------------------------------------------------- results
lc_finish
args=("host=$out/host/driver.json")
for v in "${variants[@]}"; do args+=("$v=$out/$v/driver.json+$out/$v/lifecycle/lifecycle.json"); done
WVLC_HEADING="weevils on blank Linux machines: the public line, then its lifecycle" node "$here/results.mjs" "$out/linux.json" "$out/linux.md" "${args[@]}"
cat "$out/linux.md"
echo "evidence: $out"
grep -q '"result": "\(fail\|blocked\)"' "$out/linux.json" && { echo FAIL; exit 1; }
echo PASS
