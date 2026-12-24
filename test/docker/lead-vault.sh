#!/usr/bin/env bash
# The relay and bare Git remote live outside both app containers, on an isolated network.
# No live tokens, addresses, vault, agents or DNS. Kill the entire original host.
# WEEVILS_COPY_LARGE=1 adds a 384 MiB archive, a 16 MiB upload and loss of the Git witness.
set -euo pipefail
cd "$(dirname "$0")/../.."
export WEEVILS_TEST_COPIES=$(mktemp -d)
export WEEVILS_COPY_WAIT=1 WEEVILS_COPY_RESTARTABLE=1
net="fleet-$$"; hub="first-$$"; pc="second-$$"; edge="edge-$$"; fresh="restored-$$"; primary="primary-$$"
cleanup() {
  if [ "$?" != 0 ]; then
    for box in "$edge" "weevils-copy-$fresh" "weevils-copy-$hub" "weevils-copy-$pc"; do docker logs "$box" 2>&1 | grep -E 'fleet|lead|Error|address|relay' | tail -15 || true; done
  fi
  scripts/test-copy.sh down "$hub"
  scripts/test-copy.sh down "$pc"
  scripts/test-copy.sh down "$fresh"
  docker rm -f "$edge" "$primary" >/dev/null 2>&1 || true
  docker network rm "$net" >/dev/null 2>&1 || true
  rm -rf "$WEEVILS_TEST_COPIES"
}
trap cleanup EXIT
docker network create --internal "$net" >/dev/null
WEEVILS_COPY_ORCHESTRATOR=1 WEEVILS_COPY_MACHINE=first scripts/test-copy.sh up "$hub" 46231
WEEVILS_COPY_MACHINE=second scripts/test-copy.sh up "$pc" 46233
docker run -d --name "$edge" --network "$net" --network-alias relay.example.test -w /tmp weevils-test-copy:1 sleep infinity >/dev/null
docker cp server "$edge:/tmp/server"
docker cp shared "$edge:/tmp/shared"
docker run -d --name "$primary" --network "$net" --network-alias first.example.test --network-alias relay.first.example.test -w /tmp weevils-test-copy:1 sleep infinity >/dev/null
docker cp server "$primary:/tmp/server"
docker cp shared "$primary:/tmp/shared"
docker exec -d "$primary" node --input-type=module -e '
import {startLinkRelay} from "./server/link-relay.ts"
startLinkRelay({host:"0.0.0.0",port:4183,domain:"first.example.test",dataFile:"/tmp/relay.json"})'
docker exec "$edge" git init --bare -q /tmp/store.git
docker exec -d "$edge" git daemon --base-path=/tmp --export-all --enable=receive-pack /tmp/store.git
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj '/CN=app.example.test' -addext 'subjectAltName=DNS:app.example.test' -keyout "$WEEVILS_TEST_COPIES/key" -out "$WEEVILS_TEST_COPIES/cert" 2>/dev/null
docker cp "$WEEVILS_TEST_COPIES/key" "$edge:/tmp/key"
docker cp "$WEEVILS_TEST_COPIES/cert" "$edge:/tmp/cert"
docker exec -d "$edge" node --input-type=module -e '
import https from "node:https"
import http from "node:http"
import fs from "node:fs"
https.createServer({key:fs.readFileSync("key"),cert:fs.readFileSync("cert")},async(req,res)=>{
  // Probe before routing. Never replay a phone write on another upstream.
  let host="127.0.0.1"
  try {
    const probe=await new Promise((resolve,reject)=>{
      http.get({host:"first.example.test",port:4183,path:"/api/lead/door",timeout:1200,headers:{host:"mobile.first.example.test"}},r=>{
        r.resume(); resolve(r.statusCode)
      }).on("timeout",function(){this.destroy()}).on("error",reject)
    })
    if(probe===200)host="first.example.test"
  } catch {}
  req.pipe(http.request({host,port:4183,path:req.url,headers:{...req.headers,host:host==="first.example.test"?"mobile.first.example.test":"mobile.example.test"},method:req.method}, r=>{
    res.writeHead(r.statusCode,{...r.headers,"x-test-relay":host}); r.pipe(res)
  }))
}).listen(443,"127.0.0.1")
import {startLinkRelay} from "./server/link-relay.ts"
startLinkRelay({host:"0.0.0.0",port:4183,domain:"example.test",dataFile:"/tmp/relay.json"})'
for name in "$hub" "$pc"; do
  docker network connect "$net" "weevils-copy-$name"
  docker network disconnect bridge "weevils-copy-$name"
  dir=$WEEVILS_TEST_COPIES/$name
  mkdir -p "$dir/.config/weevils" "$dir/.local/share/weevils"
  printf '%s\n' WEEVILS_DISCOVER=0 WEEVILS_LINK_REPORT=0 >"$dir/.config/weevils/env"
  echo '{"remote":"git://relay.example.test/store.git"}' >"$dir/.config/weevils/vault.json"
done
a=$WEEVILS_TEST_COPIES/$hub
b=$WEEVILS_TEST_COPIES/$pc
sleep 1
first_token=$(docker exec "$edge" curl -sf -d '{"handle":"mobile"}' http://relay.first.example.test:4183/v1/claim | jq -er .token)
token=$(docker exec "$edge" curl -sf -d '{"handle":"mobile"}' http://127.0.0.1:4183/v1/claim | jq -er .token)
printf '%s\n' WEEVILS_LINK_HANDLE=mobile "WEEVILS_LINK_TOKEN=$first_token" WEEVILS_LINK_RELAY=http://relay.first.example.test:4183 "WEEVILS_LINK_TOKEN_ALT=$token" WEEVILS_LINK_RELAY_ALT=http://relay.example.test:4183 WEEVILS_PUBLIC_URL=https://app.example.test >>"$a/.config/weevils/env"
printf 'phone-code-123' >"$a/.config/weevils/secret"
openssl rand -base64 32 >"$a/.config/weevils/vault.key"

if [ "${WEEVILS_COPY_LARGE:-0}" = 1 ]; then
  mkdir -p "$a/.local/share/weevils/reports"
  dd if=/dev/urandom bs=1048576 count=384 > "$a/.local/share/weevils/reports/large.bin" 2>/dev/null
fi
docker exec "weevils-copy-$hub" node --input-type=module -e '
import {recoveryCode} from "./server/weevbook/vault.ts"
import {location} from "./server/lead-vault.ts"
console.log(recoveryCode(location().key))' >"$WEEVILS_TEST_COPIES/recovery"
touch "$a/ready"
phone() { docker exec "$edge" curl -fsS -m 60 --resolve app.example.test:443:127.0.0.1 --cacert /tmp/cert -H 'origin: https://app.example.test' -H 'content-type: application/json' -b /tmp/jar "https://app.example.test/api/$@"; }
wait_for() {
  for i in $(seq 1 240); do if "$@" >/dev/null 2>&1; then return; fi; sleep 1; done
  echo "timeout: $1"; return 1
}
wait_for phone me
phone login -c /tmp/jar -d '{"secret":"phone-code-123"}' | jq -e .ok
phone snapshot | jq -e '.machines[0].id=="first"'
# Real Connections flow, including a signed-in device, without sshd. The separate
# blank-image test exercises the installer. Here both app bundles are already built.
phone connections -d '{"id":"machine","action":"connect"}' >/dev/null
invite() { phone connections | jq -er '.[] | select(.id=="machine") | .step.line // empty' ; }
wait_for invite
code=$(invite | awk '{print $NF}')
test ! -e "$a/.local/share/weevils/lead/core.git"
pub="ssh-ed25519 $(openssl rand -base64 48)"
reply=$(phone "join/$code" --data-urlencode id=second --data-urlencode "key=$pub" --data-urlencode "vault=$pub")
grep -qx 'activate=1' <<<"$reply"
id=$(sed -n 's/^id=//p' <<<"$reply")
sed -n 's/^vault_key=//p' <<<"$reply" >"$b/.config/weevils/vault.key"
printf '%s\n' WEEVILS_LEAD=1 WEEVILS_LEAD_VAULT=1 >>"$b/.config/weevils/env"
activated() { phone "join/$code/activate" --data-urlencode "id=$id" | grep -qx ready; }
wait_for activated
grep -qx WEEVILS_LEAD=1 "$a/.config/weevils/env"
docker exec "$edge" git --git-dir=/tmp/store.git rev-parse --verify refs/core/state >/dev/null
echo 'PASS second connection activated the first leader with no manual seed'
primary_ok() { phone lead/door -D - | grep -qi 'x-test-relay: first.example.test'; }
wait_for primary_ok
docker kill "$primary" >/dev/null
wait_for phone lead/door
phone snapshot | jq -e '.machines[0].id=="first"'
echo "PASS first relay gone, same address and login via second relay"
touch "$b/ready"
following() { docker exec "weevils-copy-$pc" sh -c 'curl -sf -H @/copy/.local/share/weevils/local-token http://127.0.0.1:46233/api/lead/status' | jq -e '.role=="follower" and .leader=="first"'; }
wait_for following
echo "First machine serves the phone, second sees the leader"
data=$a/.local/share/weevils
local_write() {
  docker exec "weevils-copy-$hub" curl -fsS -m 60 -H @/copy/.local/share/weevils/local-token -H 'content-type: application/json' "http://127.0.0.1:46231/api/$1" -d "$2"
}
mkdir -p "$data/work/proof"
echo 'Violet report text' > "$data/work/proof/about.md"
local_write pages '{"path":"/copy/.local/share/weevils/work/proof/about.md","title":"Violet report","kind":"report","slug":"violet"}' | jq -e '.slug=="violet"'
local_write foryou/post '{"text":"The violet report is ready."}' >/dev/null
phone boss/asks -d '{"text":"Check the violet report"}' | jq -e '.ask.text=="Check the violet report"'
draft=$(phone optimizers -d '{}' | jq -er .item.id)
check_app() {
  phone boss/asks | jq -e '.asks | any(.text=="Check the violet report")'
  phone pages/violet/markdown | jq -e '.markdown | contains("Violet report text")'
  phone foryou | jq -e 'any(.. | strings; contains("The violet report is ready."))'
  phone "auto/$draft" | jq -e --arg id "$draft" 'any(.. | strings; .==$id)'
  echo "PASS phone reads the request, page, For you post and automation draft"
}
check_app
for dir in boss pages automation-configs foryou-posters; do mkdir -p "$data/$dir"; echo "example-$dir" >"$data/$dir/proof"; done
if [ "${WEEVILS_COPY_LARGE:-0}" = 1 ]; then
  dd if=/dev/urandom bs=1048576 count=16 > "$data/reports/later.bin" 2>/dev/null
fi
phone memory -d '{"text":"Project colour is violet"}' | jq -e '.item.text=="Project colour is violet"'
start=$SECONDS
docker kill "weevils-copy-$hub" >/dev/null
echo 'Original machine killed immediately after acknowledgement'
wait_for phone lead/door
phone snapshot | jq -e '.machines[0].id=="second"'
echo "Takeover after $((SECONDS-start)) seconds"
phone memory | jq -e '.items | any(.text=="Project colour is violet")'
check_app
for dir in boss pages automation-configs foryou-posters; do cmp "$data/$dir/proof" "$b/.local/share/weevils/$dir/proof"; done
phone memory -d '{"text":"Second machine accepts changes"}' | jq -e '.item.text=="Second machine accepts changes"'
docker start "weevils-copy-$hub" >/dev/null
sleep 7
phone snapshot | jq -e '.machines[0].id=="second"'
echo 'PASS same address, cookie, memory, content, new writes and returning host'

# Only the encrypted remote, phone and recovery words remain. No config, key, mirror or
# other folder of the previous machines is mounted in this third, freshly created one.
docker kill "weevils-copy-$hub" "weevils-copy-$pc" >/dev/null
WEEVILS_COPY_MACHINE=recovered scripts/test-copy.sh up "$fresh" 46235
docker network connect "$net" "weevils-copy-$fresh"
docker network disconnect bridge "weevils-copy-$fresh"
docker exec -i "weevils-copy-$fresh" node server/weevbook/cli.ts vault restore --core --code-stdin --remote git://relay.example.test/store.git <"$WEEVILS_TEST_COPIES/recovery"
c=$WEEVILS_TEST_COPIES/$fresh
printf '%s\n' WEEVILS_LEAD=1 WEEVILS_LEAD_VAULT=1 WEEVILS_DISCOVER=0 WEEVILS_LINK_REPORT=0 >"$c/.config/weevils/env"
touch "$c/ready"
wait_for phone lead/door
phone snapshot | jq -e '.machines[0].id=="recovered"'
phone memory | jq -e '(.items | any(.text=="Project colour is violet")) and (.items | any(.text=="Second machine accepts changes"))'
check_app
for dir in boss pages automation-configs foryou-posters; do cmp "$data/$dir/proof" "$c/.local/share/weevils/$dir/proof"; done
echo 'PASS both machines gone, fresh recovery from words and Git only'

if [ "${WEEVILS_COPY_LARGE:-0}" = 1 ]; then
  for f in large.bin later.bin; do cmp "$data/reports/$f" "$c/.local/share/weevils/reports/$f"; done
  echo 'PASS 400 MiB recovered byte for byte'
  # The proxy and relay stay up, only the Git remote ceases answering.
  docker exec "$edge" mv /tmp/store.git /tmp/offline.git
  if phone memory -d '{"text":"This must never be acknowledged"}'; then exit 1; fi
  sleep 34
  if phone lead/door; then exit 1; fi
  echo 'PASS no witness, refused the write and stopped leading'
fi
