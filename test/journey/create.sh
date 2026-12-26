#!/usr/bin/env bash
set -euo pipefail
[[ $1 =~ ^journey-[a-f0-9]{16}$ ]]
# The container expires even if the driver or the connection disappears.
runtime=(docker)
if ! docker info >/dev/null 2>&1; then
  runtime=(sudo -n docker)
fi
"${runtime[@]}" run --rm -d --init --name "$1" --cpus=4 --memory=6g --pids-limit=1024 \
  --log-driver none ubuntu:24.04 sleep 4500
