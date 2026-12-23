#!/usr/bin/env bash
# The relay and bare Git remote live outside both app containers, on an isolated network.
# No live tokens, addresses, vault, agents or DNS. Kill the entire original host.
set -euo pipefail
cd "$(dirname "$0")/../.."
export WEEVILS_TEST_COPIES=$(mktemp -d)
export WEEVILS_COPY_WAIT=1 WEEVILS_COPY_RESTARTABLE=1
net="fleet-$$"; hub="first-$$"; pc="second-$$"; edge="edge-$$"
cleanup() {
  if [ "$?" != 0 ]; then
    for box in "$edge" "weevils-copy-$hub" "weevils-copy-$pc"; do docker logs "$box" 2>&1 | grep -E 'fleet|lead|Error|address|relay' | tail -15 || true; done
  fi
  scripts/test-copy.sh down "$hub"
  scripts/test-copy.sh down "$pc"
  docker rm -f "$edge" >/dev/null 2>&1 || true
  docker network rm "$net" >/dev/null 2>&1 || true
  rm -rf "$WEEVILS_TEST_COPIES"
}
trap cleanup EXIT
docker network create --internal "$net" >/dev/null
WEEVILS_COPY_MACHINE=first scripts/test-copy.sh up "$hub" 46231
WEEVILS_COPY_MACHINE=second scripts/test-copy.sh up "$pc" 46233
docker run -d --name "$edge" --network "$net" --network-alias relay.example.test -w /tmp weevils-test-copy:1 sleep infinity >/dev/null
docker cp server "$edge:/tmp/server"
docker cp shared "$edge:/tmp/shared"
docker exec "$edge" git init --bare -q /tmp/store.git
docker exec -d "$edge" git daemon --base-path=/tmp --export-all --enable=receive-pack /tmp/store.git
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj '/CN=app.example.test' -addext 'subjectAltName=DNS:app.example.test' -keyout "$WEEVILS_TEST_COPIES/key" -out "$WEEVILS_TEST_COPIES/cert" 2>/dev/null
docker cp "$WEEVILS_TEST_COPIES/key" "$edge:/tmp/key"
docker cp "$WEEVILS_TEST_COPIES/cert" "$edge:/tmp/cert"
docker exec -d "$edge" node --input-type=module -e '
import https from "node:https"
import http from "node:http"
import fs from "node:fs"
https.createServer({key:fs.readFileSync("key"),cert:fs.readFileSync("cert")},(req,res)=>{
  req.pipe(http.request({host:"127.0.0.1",port:4183,path:req.url,headers:{...req.headers,host:"mobile.example.test"},method:req.method}, r=>{
    res.writeHead(r.statusCode,r.headers); r.pipe(res)
  }))
}).listen(443,"127.0.0.1")
import {startLinkRelay} from "./server/link-relay.ts"
startLinkRelay({host:"0.0.0.0",port:4183,domain:"example.test",dataFile:"/tmp/relay.json"})'
for name in "$hub" "$pc"; do
  docker network connect "$net" "weevils-copy-$name"
  docker network disconnect bridge "weevils-copy-$name"
  dir=$WEEVILS_TEST_COPIES/$name
  mkdir -p "$dir/.config/weevils" "$dir/.local/share/weevils"
  printf '%s\n' WEEVILS_LEAD=1 WEEVILS_LEAD_VAULT=1 WEEVILS_DISCOVER=0 WEEVILS_LINK_REPORT=0 >"$dir/.config/weevils/env"
  echo '{"remote":"git://relay.example.test/store.git"}' >"$dir/.config/weevils/vault.json"
done
a=$WEEVILS_TEST_COPIES/$hub
b=$WEEVILS_TEST_COPIES/$pc
sleep 1
token=$(docker exec "$edge" curl -sf -d '{"handle":"mobile"}' http://127.0.0.1:4183/v1/claim | jq -er .token)
printf '%s\n' WEEVILS_LINK_HANDLE=mobile "WEEVILS_LINK_TOKEN=$token" WEEVILS_LINK_RELAY=http://relay.example.test:4183 WEEVILS_PUBLIC_URL=https://app.example.test >>"$a/.config/weevils/env"
printf 'phone-code-123' >"$a/.config/weevils/secret"
openssl rand -base64 32 >"$a/.config/weevils/vault.key"
cp "$a/.config/weevils/vault.key" "$b/.config/weevils/vault.key"
docker exec "weevils-copy-$hub" node server/lead-vault.ts seed
touch "$a/ready"
phone() { docker exec "$edge" curl -fsS -m 18 --resolve app.example.test:443:127.0.0.1 --cacert /tmp/cert -H 'origin: https://app.example.test' -H 'content-type: application/json' -b /tmp/jar "https://app.example.test/api/$@"; }
wait_for() {
  for i in $(seq 1 100); do if "$@" >/dev/null 2>&1; then return; fi; sleep 1; done
  echo "timeout: $1"; return 1
}
wait_for phone lead/door
phone login -c /tmp/jar -d '{"secret":"phone-code-123"}' | jq -e .ok
phone snapshot | jq -e '.machines[0].id=="first"'
touch "$b/ready"
following() { docker exec "weevils-copy-$pc" sh -c 'curl -sf -H @/copy/.local/share/weevils/local-token http://127.0.0.1:46233/api/lead/status' | jq -e '.role=="follower" and .leader=="first"'; }
wait_for following
echo "First machine serves the phone, second sees the leader"
data=$a/.local/share/weevils
for dir in boss pages automation-configs foryou-posters; do mkdir -p "$data/$dir"; echo "example-$dir" >"$data/$dir/proof"; done
phone memory -d '{"text":"Project colour is violet"}' | jq -e '.item.text=="Project colour is violet"'
docker kill "weevils-copy-$hub" >/dev/null
echo 'Original machine killed immediately after acknowledgement'
wait_for phone lead/door
phone snapshot | jq -e '.machines[0].id=="second"'
phone memory | jq -e '.items | any(.text=="Project colour is violet")'
for dir in boss pages automation-configs foryou-posters; do cmp "$data/$dir/proof" "$b/.local/share/weevils/$dir/proof"; done
phone memory -d '{"text":"Second machine accepts changes"}' | jq -e '.item.text=="Second machine accepts changes"'
docker start "weevils-copy-$hub" >/dev/null
sleep 7
phone snapshot | jq -e '.machines[0].id=="second"'
echo 'PASS same address, cookie, memory, content, new writes and returning host'
