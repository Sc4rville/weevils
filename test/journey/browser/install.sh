#!/usr/bin/env bash
# No account material until all browser downloads and npm installs finish.
set -euo pipefail
if [[ $(uname) == Linux ]]; then
  [[ -f /.dockerenv && $HOME == /home/ubuntu ]]
else
  [[ ${RUNNER_ENVIRONMENT:-} == github-hosted && ${GITHUB_EVENT_NAME:-} == workflow_dispatch ]]
fi
cd "$HOME/journey"
npm ci --ignore-scripts --no-audit --no-fund
command -v codex || npm i --prefix "$HOME/.local" -g --no-audit --no-fund @openai/codex
./node_modules/.bin/playwright install --only-shell chromium
if [[ $(uname) == Linux ]]; then
  # The app may already be preparing Chromium in the background.
  for _ in {1..15}; do
    if node --input-type=module -e 'import {chromium} from "playwright"; await (await chromium.launch()).close()' 2>/dev/null; then exit 0; fi
    if sudo -n env PATH="$PATH" ./node_modules/.bin/playwright install-deps chromium; then exit 0; fi
    sleep 10
  done
  exit 1
fi
