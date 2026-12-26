#!/usr/bin/env bash
# Install a private, reviewed copy. A checkout changing overnight must not change
# what reads subscriptions. Re-run after reviewing changes to the journey.
set -euo pipefail
umask 077
cd "$(dirname "$0")"
bin=$HOME/.local/share/weevils-journey
units=$HOME/.config/systemd/user
mkdir -p "$bin" "$units"
for f in accounts.mjs base.sh create.sh install.sh phone.mjs run.mjs seed.mjs; do
  install -m 600 "$f" "$bin/$f"
done
command -v weevils >/dev/null
node=$(command -v node)
cat > "$units/weevils-journey.service" <<UNIT
[Unit]
Description=First message and delegated result on fresh machines
[Service]
Type=oneshot
WorkingDirectory=%h/.local/share/weevils-journey
Environment="PATH=%h/.local/bin:$(dirname "$node"):/usr/local/bin:/usr/bin:/bin"
ExecStart="$node" run.mjs --post
TimeoutStartSec=90min
UMask=0077
UNIT
cat > "$units/weevils-journey.timer" <<'UNIT'
[Unit]
Description=Nightly subscription journey
[Timer]
OnCalendar=*-*-* 02:15:00 UTC
Persistent=true
[Install]
WantedBy=timers.target
UNIT
systemctl --user daemon-reload
systemctl --user enable --now weevils-journey.timer
systemctl --user list-timers weevils-journey.timer
