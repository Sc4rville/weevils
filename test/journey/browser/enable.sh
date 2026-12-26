#!/usr/bin/env bash
# The app refuses automated sends by design outside disposable machines.
set -euo pipefail
if [[ $(uname) == Linux ]]; then
  [[ -f /.dockerenv && $HOME == /home/ubuntu ]]
else
  [[ ${RUNNER_ENVIRONMENT:-} == github-hosted && ${GITHUB_EVENT_NAME:-} == workflow_dispatch ]]
fi
weevils-service config set WEEVILS_ALLOW_LOCAL_VOICE 1
weevils-service restart >/dev/null 2>&1
for _ in {1..60}; do
  if curl -sf http://127.0.0.1:4179/api/me >/dev/null; then exit 0; fi
  sleep 1
done
exit 1
