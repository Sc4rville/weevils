#!/usr/bin/env bash
# Run only inside the disposable Ubuntu machine. Keep installer output (including the
# one-time login URL) there. No ports, relay, updates, or credentials during install.
set -euo pipefail
[[ -f /.dockerenv && $HOME == /home/ubuntu && $(id -un) == ubuntu ]]
umask 077
export USER=ubuntu
case "$1" in
  release) curl -fsSL https://tryweevils.com | sh -s -- --no-link --no-auto-update ;;
  next)
    # Same bootstrap, selecting the signed snapshot published under /next/.
    curl -fsSL https://tryweevils.com | sed 's@/weevils\.bundle@/next/weevils.bundle@g' |
      sh -s -- --no-link --no-auto-update ;;
  *) exit 2 ;;
esac > .journey-install 2>&1
export PATH=$HOME/.local/bin:$HOME/.local/share/weevils/sys/bin:$PATH
grep -qx 'status=ok' weevils-install.log
git -C weevils log -1 --format=%s | grep -Ex 'weevils [a-f0-9]{7,40}'
curl -fsS http://127.0.0.1:4179/api/me >/dev/null
