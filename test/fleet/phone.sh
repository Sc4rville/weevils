#!/usr/bin/env bash
# Run the installer's actual privilege and route functions. The CLI doubles
# record calls without opening a port or changing the runner's system settings.
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export work
export PATH="$work:$PATH"
cat >"$work/tailscale" <<'TS'
#!/bin/bash
set -eu
[ "${TAILSCALE_BE_CLI:-}" = 1 ] || [ "$1" = set ]
echo "$*" >>"$work/calls"
case "$1 $2" in
  'status --json') echo '{"BackendState":"Running","Self":{"DNSName":"desk.example.ts.net."}}' ;;
  'debug prefs') printf '{"OperatorUser":"%s"}\n' "$(cat "$work/operator")" ;;
  'set --operator='*) [ "${granted:-}" = 1 ]; echo "${2#*=}" >"$work/operator" ;;
  'serve status') cat "$work/state" ;;
  'serve --bg'|'funnel --bg')
    [ -z "${granted:-}" ] && [ "$3" = --yes ] && [ "$4" = --https ] || exit 3
    if [ "$OS" != Darwin ]; then [ "$(cat "$work/operator")" = "$(id -un)" ] || exit 4; fi
    jq --arg port "$5" --arg s "desk.example.ts.net:$5" --arg target "$6" --arg kind "$1" '
      if .TCP[$port] then error("occupied") else
      .TCP[$port].HTTPS=true | .Web[$s].Handlers["/"].Proxy=$target | .AllowFunnel[$s]=($kind=="funnel") end
    ' "$work/state" >"$work/after"
    mv "$work/after" "$work/state" ;;
  *) exit 5 ;;
esac
TS
cat >"$work/sudo" <<'SUDO'
#!/bin/bash
set -eu
echo "sudo $*" >>"$work/calls"
case "$1" in
  -v) touch "$work/grant" ;;
  -n) test -f "$work/grant" || exit 1
      shift; if [ "$1" = tailscale ]; then granted=1 exec "$@"; fi
      [ "$1" = true ] || [ "$1" = loginctl ] ;;
  *) exit 1 ;;
esac
SUDO
chmod +x "$work/tailscale" "$work/sudo"
# Source only the self-contained helper section. A pipe install has no checkout yet.
eval "$(sed -n '/^limit() {/,/^# Homebrew: in the PATH/p' install.sh)"
t() { echo "$1"; }
info() { :; }
confirm() { return 0; }
die() { echo "unexpected failure: $*" >&2; exit 1; }
no_root() { exit 3; }
export OS
OS=$(uname -s)
TS_URL='' TS_ROUTE='' SUDO=none SUDO_PW=1 AGENT=1 DOMAIN=''
echo '{}' >"$work/state"
echo previous >"$work/operator"
: >"$work/calls"
prepare_access 0
test ! -s "$work/calls"
TS_ROUTE=serve
if [ "$OS" = Linux ]; then
  test "$(id -u)" != 0
  # The same authorization the package manager uses. Even an untrusted
  # USER variable must not change who receives operator permission.
  TTY=0
  if (prepare_access 1) 2>/dev/null; then exit 1; fi
  test "$(cat "$work/operator")" = previous
  ! grep -q '^sudo' "$work/calls" || exit 1
  AGENT=0 TTY=1 SUDO=sudo USER=wrong
  if [ ! -t 0 ]; then touch "$work/grant"; fi
  prepare_access 1
  if [ -t 0 ]; then test "$(grep -c '^sudo -v$' "$work/calls")" = 1; fi
  test "$SUDO" = 'sudo -n'
  test "$(cat "$work/operator")" = "$(id -un)"
  test "$(grep -c '^sudo -n tailscale set --operator=' "$work/calls")" = 1
  mv "$work/grant" "$work/expired"
  AGENT=1 SUDO=none
  prepare_access 0
else
  test "$OS" = Darwin
  prepare_access 0
  ! grep -Eq '^sudo|^debug|^set ' "$work/calls" || exit 1
fi
before=$(grep -c '^sudo' "$work/calls" || true)
ts_route 4179
test "$TS_URL" = https://desk.example.ts.net
TS_URL=''
ts_route 4179
test "$(grep -c '^serve --bg' "$work/calls")" = 1
jq '.TCP["8443"].HTTPS=true | .Web["desk.example.ts.net:8443"].Handlers["/"].Proxy="http://127.0.0.1:8081"' "$work/state" >"$work/other"
mv "$work/other" "$work/state"
TS_URL='' TS_ROUTE=funnel
ts_route 4179
test "$TS_URL" = https://desk.example.ts.net:10000
jq -e '.Web["desk.example.ts.net:8443"].Handlers["/"].Proxy=="http://127.0.0.1:8081" and .AllowFunnel["desk.example.ts.net:10000"] and (.AllowFunnel["desk.example.ts.net:443"]|not)' "$work/state" >/dev/null
test "$before" = "$(grep -c '^sudo' "$work/calls" || true)"
echo "PASS $OS phone routes, no later elevation, existing listeners preserved (simulated Tailscale CLI)"
