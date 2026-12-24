#!/usr/bin/env bash
# Ubuntu with curl and sudo. The fixture node is outside PATH. No developer's git config or sign-ins.
set -euo pipefail
cd "$(dirname "$0")/../.."
export WEEVILS_TEST_COPIES=$(mktemp -d)
export WEEVILS_COPY_WAIT=1 WEEVILS_TEST_COPY_IMAGE=wv-blank-join:1
name=join-$$
cleanup() {
  scripts/test-copy.sh down "$name"
  rm -rf "$WEEVILS_TEST_COPIES"
}
trap cleanup EXIT
docker image inspect weevils-test-copy:1 >/dev/null 2>&1 || docker build -q -t weevils-test-copy:1 scripts/test-copy
docker build -q -t "$WEEVILS_TEST_COPY_IMAGE" - <test/fleet/Dockerfile
scripts/test-copy.sh up "$name" 46237
dest=$WEEVILS_TEST_COPIES/$name
mkdir "$dest/source"
git archive HEAD | tar -C "$dest/source" -xf -
git -C "$dest/source" init -q
git -C "$dest/source" add .
git -C "$dest/source" -c user.name=test -c user.email=user@example.com commit -qm fixture
node test/fleet/join.mjs init "$dest/fixture"
docker exec -w /copy/source "weevils-copy-$name" bash -c '
  for x in git ssh tmux gh claude node codex; do if command -v "$x"; then exit 1; fi; done
  unset WEEVILS_MACHINE WEEVILS_ORCHESTRATOR WEEVILS_HOST WEEVILS_PORT WEEVILS_HOOK_PORT
  exec bash test/fleet/paste.sh /copy/fixture /opt/fixture-node'
docker exec -t -w /copy/source "weevils-copy-$name" /bin/bash test/fleet/phone.sh
