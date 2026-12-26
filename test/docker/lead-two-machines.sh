#!/usr/bin/env bash
# The core on every machine, one leader (docs/project/core-everywhere.md), with real weevilsd on two Docker machines:
# a hub (the VPS: sshd, the witness, the address the phone opens) and a pc that joined it (a key held to its tunnel by
# weevils-service remote-shell, the reverse tunnel and the forward to the hub's core, exactly as join.sh sets them up).
# The "phone" signs in once through the hub's port and keeps calling it. Ends with PASS or FAIL. KEEP=1 keeps the
# containers. The clock is short (a 6 s lease); the rules are the real ones.
#
# The story:
#   1. both up: the hub leads, the pc follows and receives the hub's state (its mirror);
#   2. the hub's core is killed (SIGKILL) and stays down: the pc takes the lease once it is free, becomes leader with
#      the mirror (the phone's sign-in included); the hub's core comes back as a follower and passes the phone to the pc;
#   3. the pc hands back to the hub, the machine preferred, once it has been healthy for a while;
#   4. the hub is saturated (a third of a CPU, 70 % of it stolen by the « hypervisor »): it hands over to the pc;
#   5. never two leaders: every role change is checked against the witness's term.
set -uo pipefail
root=${WEEVILS_CHECKOUT:-$(git -C "$(dirname "$0")" rev-parse --show-toplevel)}
live=${WEEVILS_LIVE_CHECKOUT:-$HOME/projects/weevils}
work=$(mktemp -d)
tag=$$
fails=0
net=weevils-lead-$tag
HC=weevils-lead-hub-$tag
PC=weevils-lead-pc-$tag
cleanup() {
  if [ "${KEEP:-0}" != 1 ]; then
    docker rm -f "$HC" "$PC" >/dev/null 2>&1
    docker network rm "$net" >/dev/null 2>&1
    rm -rf "$work"
  else echo "kept: $work $HC $PC"; fi
}
trap cleanup EXIT
say() { printf '\n\e[30;43m %s \e[0m\n' "$*"; }
ok() { printf '  \e[32mok\e[0m   %s\n' "$1"; }
bad() { printf '  \e[31mFAIL\e[0m %s\n' "$1"; fails=$((fails + 1)); }
as() { local c=$1; shift; docker exec -u user -e HOME=/home/user "$c" bash -c "$*"; }

command -v docker >/dev/null || { echo "docker is not installed"; exit 2; }
image=weevils-lead-test:1
say "image (node 22, ssh, tmux, git) and network"
docker image inspect "$image" >/dev/null 2>&1 || docker build -q -t "$image" - >/dev/null <<'DOCKERFILE' || { echo "docker build failed"; exit 1; }
FROM node:22-bookworm
RUN apt-get update -qq && apt-get install -y -qq git openssh-server openssh-client tmux procps curl jq >/dev/null && mkdir -p /run/sshd \
 && useradd -m -s /bin/bash user && git config --system user.name user && git config --system user.email user@example.com
DOCKERFILE
docker network create "$net" >/dev/null
# This checkout's code; the interface already built in the live checkout (a core leads only with it); its dependencies
# mounted read-only.
tar -C "$root" --exclude=node_modules -czf "$work/code.tgz" server shared package.json
tar -C "$live" -czf "$work/dist.tgz" dist/index.html next/dist/index.html
deps=$(cd "$live/node_modules" && pwd -P)
# Each machine reads its CPU steal from a file the test writes (the host's own steal is not this test's): idle until
# step 4 plays a hypervisor taking 70 % of the hub's CPU, as the VPS's host did. The host's load is not counted either.
TIMING="WEEVILS_LEAD_PROC_STAT=/home/user/stat WEEVILS_LEAD_LOAD=1000 WEEVILS_LEAD_LEASE_MS=10000 WEEVILS_LEAD_GRACE_MS=3000 WEEVILS_LEAD_RENEW_MS=3000 WEEVILS_LEAD_MARGIN_MS=1500 WEEVILS_LEAD_SAT_MS=8000 WEEVILS_LEAD_MIRROR_MS=3000 WEEVILS_LEAD_BACK_MS=20000 WEEVILS_LEAD_COOLDOWN_MS=15000"
for m in hub pc; do
  c=weevils-lead-$m-$tag
  docker run -d --name "$c" --hostname "$m" --network "$net" --network-alias "$m" -v "$deps:/opt/weevils/node_modules:ro" "$image" sleep infinity >/dev/null
  docker cp "$work/code.tgz" "$c:/tmp/code.tgz"
  docker cp "$work/dist.tgz" "$c:/tmp/dist.tgz"
  docker exec "$c" bash -c 'mkdir -p /opt/weevils && tar -C /opt/weevils -xzf /tmp/code.tgz && tar -C /opt/weevils -xzf /tmp/dist.tgz && chown -R user /opt/weevils/server'
  as "$c" "mkdir -p ~/.local/bin ~/.config/weevils ~/.local/share/weevils ~/projects && ln -sf /opt/weevils/server/weevils-service ~/.local/bin/weevils-service && printf 'X-Weevils-Local: %s\n' \$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n') >~/.local/share/weevils/local-token && chmod 600 ~/.local/share/weevils/local-token"
done

say "the hub: sshd, its core leads"
docker exec "$HC" /usr/sbin/sshd
as "$HC" "cat >~/.config/weevils/service.conf <<EOF
WEEVILS_ROLE=main
WEEVILS_DIR=/opt/weevils
WEEVILS_NODE=/usr/local/bin/node
WEEVILS_MAIN_HOST=''
EOF
printf '%s\n' WEEVILS_LEAD=1 WEEVILS_PORT=4179 WEEVILS_HOOK_PORT=4180 WEEVILS_ORCHESTRATOR=1 WEEVILS_MACHINE=hub WEEVILS_REMOTES=pc=http://127.0.0.1:4192 WEEVILS_LANG=en WEEVILS_LEAD_PREFER=hub WEEVILS_DISCOVER=0 WEEVILS_WEEVBOOK=0 >~/.config/weevils/env
printf 'phone-code-123' >~/.config/weevils/secret"

say "the pc: its key on the hub as join.ts writes it, its tunnel, its core follows"
as "$PC" 'mkdir -p ~/.ssh && chmod 700 ~/.ssh && ssh-keygen -q -t ed25519 -N "" -f ~/.ssh/weevils_ed25519'
key=$(docker exec "$PC" cat /home/user/.ssh/weevils_ed25519.pub)
line=$(docker exec -w /opt/weevils "$HC" node -e 'import("./server/join.ts").then((j) => console.log(j.authorizedLine("/home/user/.local/bin/weevils-service", "pc", 4192, process.argv[1], 4179)))' "$key")
as "$HC" "mkdir -p ~/.ssh ~/.config/weevils/remotes && chmod 700 ~/.ssh && printf '%s\n' '$line' >~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys"
docker exec "$PC" cat /home/user/.local/share/weevils/local-token | docker exec -i -u user -e HOME=/home/user "$HC" bash -c 'cat >~/.config/weevils/remotes/pc.token && chmod 600 ~/.config/weevils/remotes/pc.token'
as "$PC" "printf '\n# weevils (join.sh): the main machine\nHost weevils-hub\n  HostName hub\n  User user\n  IdentityFile ~/.ssh/weevils_ed25519\n  IdentitiesOnly yes\n  StrictHostKeyChecking accept-new\n' >>~/.ssh/config && chmod 600 ~/.ssh/config
cat >~/.config/weevils/service.conf <<EOF
WEEVILS_ROLE=secondary
WEEVILS_DIR=/opt/weevils
WEEVILS_NODE=/usr/local/bin/node
WEEVILS_MAIN_HOST='weevils-hub'
WEEVILS_TUNNEL_PORT=4192
EOF
printf '%s\n' WEEVILS_LEAD=1 WEEVILS_PORT=4179 WEEVILS_HOOK_PORT=4180 WEEVILS_ORCHESTRATOR=0 WEEVILS_MACHINE=pc WEEVILS_LANG=en WEEVILS_LEAD_PREFER=hub WEEVILS_DISCOVER=0 WEEVILS_WEEVBOOK=0 >~/.config/weevils/env"
as "$PC" 'ssh -o BatchMode=yes weevils-hub true' && ok "the pc reaches the hub with its key (forced command)" || { bad "no SSH from the pc"; exit 1; }

# weevilsd as the service runs it: started again after any exit (systemd Restart=always); ~/down keeps it down.
# stat <container> <steal %>: a /proc/stat whose counters move 100 ticks a second, that share of them stolen.
stat() {
  docker exec -u user "$1" bash -c 'kill "$(cat /home/user/stat.pid 2>/dev/null)" 2>/dev/null; true'
  docker exec -d -u user "$1" bash -c "echo \$\$ >/home/user/stat.pid; n=0; while :; do n=\$((n + 100)); s=\$((n * $2 / 100)); echo \"cpu  \$((n - s)) 0 0 0 0 0 0 \$s 0 0\" >/home/user/stat.tmp && mv /home/user/stat.tmp /home/user/stat; sleep 1; done"
}
stat "$HC" 0
stat "$PC" 0
core() { docker exec -d -u user -e HOME=/home/user -w /opt/weevils "$1" bash -c "while :; do [ -e ~/down ] || env $TIMING node server/index.ts >>/tmp/core.log 2>&1; sleep 1; done"; }
core "$HC"
docker exec -d -u user -e HOME=/home/user "$PC" bash -c 'while :; do ~/.local/bin/weevils-service tunnel >>/tmp/tunnel.log 2>&1; sleep 2; done'
core "$PC"

# The phone: through the hub's port (what Caddy forwards to), its own cookie jar, from outside (a forwarded address).
# Its address is the hub's name (the cookie belongs to it), resolved to the hub's own port.
phone() { docker exec "$HC" curl -s -m 10 --resolve hub:4179:127.0.0.1 -b /tmp/jar -c /tmp/jar -H 'x-forwarded-for: 198.51.100.7' "$@"; }
status() { as "$1" "curl -s -m 5 -H @\$HOME/.local/share/weevils/local-token http://127.0.0.1:4179/api/lead/status"; }
lease() { as "$HC" 'cat ~/.local/share/weevils/lead/lease.json 2>/dev/null'; }
field() { jq -r "$1" 2>/dev/null; }
wait_for() { # wait_for <seconds> <description> <command…>
  local until=$((SECONDS + $1)) what=$2; shift 2
  while [ $SECONDS -lt $until ]; do "$@" >/dev/null 2>&1 && return 0; sleep 1; done
  echo "  timed out: $what"; return 1
}
logs() { echo '--- hub'; docker exec "$HC" grep -a '\[lead\]' /tmp/core.log | tail -n 25; echo '--- pc'; docker exec "$PC" grep -a '\[lead\]' /tmp/core.log | tail -n 25; docker exec "$PC" tail -n 5 /tmp/tunnel.log; }
box() { case "$1" in hub) echo "$HC" ;; pc) echo "$PC" ;; *) echo "$1" ;; esac; }
both_seen() { [ "$(phone http://hub:4179/api/snapshot | jq -r '[.machines[].id]|sort|join(",")')" = hub,pc ]; }
role_is() { [ "$(status "$(box "$1")" | field .role)" = "$2" ]; }
leads() { [ "$(lease | field .holder)" = "$1" ] && role_is "$1" leader; }
snap_from() { [ "$(phone http://hub:4179/api/snapshot | field '.machines[0].id')" = "$1" ]; }
# Never two leaders: each machine's role against the witness.
one_leader() {
  local h p; h=$(status "$HC" | field .role); p=$(status "$PC" | field .role)
  ! { [ "$h" = leader ] && [ "$p" = leader ]; }
}
watch_pid=''
watch_split() { # in the background: every half second, both roles; a line in $work/split when both say leader
  (while :; do one_leader || echo "$(date +%T) both lead" >>"$work/split"; sleep 0.5; done) &
  watch_pid=$!
}

say "1. both up"
wait_for 60 "the hub leads" leads hub && ok "the hub holds the lease (term $(lease | field .term))" || { bad "the hub does not lead"; logs; exit 1; }
follows() { [ "$(status "$(box "$1")" | field .leader)" = "$2" ] && role_is "$1" follower; }
wait_for 60 "the pc follows the hub" follows pc hub && ok "the pc follows" || { bad "the pc does not follow"; logs; exit 1; }
[ "$(phone -X POST -H 'content-type: application/json' -H 'origin: http://hub:4179' -d '{"secret":"phone-code-123"}' http://hub:4179/api/login | field .ok)" = true ] && ok "the phone signs in through the hub" || bad "the phone cannot sign in"
wait_for 30 "the phone sees both machines" both_seen && ok "the phone sees the hub and the pc" || bad "the phone does not see both machines"
# tokens.json exists at startup even before a browser has signed in.
mirrored_login() {
  as "$PC" 'jq -e ".tokens | length > 0" ~/.local/share/weevils/lead/mirror/data/tokens.json'
}
wait_for 60 "the mirror holds the phone's sign-in" mirrored_login && ok "the pc's mirror holds the hub's state ($(status "$PC" | field .mirror.files) files)" || { bad "no mirror on the pc"; logs; }
as "$PC" 'test ! -e ~/.local/share/weevils/lead/mirror/data/local-token && test ! -e ~/.local/share/weevils/lead/mirror/data/machine-id' && ok "never the hub's own token or id in the mirror" || bad "machine files were mirrored"

say "the phone name moves away from SSH, then the follower reconnects"
# Only the disposable PC loses the old DNS route. A fresh TCP connection must
# prove the original host key and restore the authorized machine and its port.
docker exec "$PC" bash -c 'echo "127.0.0.1 hub" >>/etc/hosts'
as "$PC" 'test -s ~/.config/weevils/ssh-peer && ! ssh -o BatchMode=yes weevils-hub true 2>/dev/null' && ok "the phone name no longer reaches SSH" || bad "the old route was not lost"
as "$PC" 'pkill -f "^ssh -T .*127.0.0.1:4192:"'
link_restored() {
  as "$PC" 'grep -qx "  HostKeyAlias hub" ~/.ssh/config && ssh -o BatchMode=yes weevils-hub true' &&
    [ "$(phone http://hub:4179/api/snapshot | field '.machines[] | select(.id == "pc") | .online')" = true ] &&
    [ "$(as "$HC" 'bash /opt/weevils/server/weevils-cli run --on pc hostname')" = pc ]
}
wait_for 45 "the pc answers by name" link_restored && ok "the follower is online and answers a remote command" || { bad "lost the follower"; logs; }

say "2. the hub's core is killed and stays down"
as "$HC" 'touch ~/down; pkill -KILL -f "^node server/index.ts"'
t0=$SECONDS
wait_for 60 "the pc leads" leads pc && ok "the pc leads, $((SECONDS - t0)) s after the kill (term $(lease | field .term))" || { bad "the pc did not take over"; logs; }
as "$PC" 'curl -s -m 5 -b /dev/null http://127.0.0.1:4179/api/lead/door' | grep -q '"leading":true' && ok "the pc's door says it leads"
as "$HC" 'rm -f ~/down'
wait_for 60 "the hub's core is back as a follower" role_is hub follower && ok "the hub's core came back as a follower" || { bad "the hub did not come back as a follower"; logs; }
wait_for 30 "the phone reaches the pc through the hub" snap_from pc && ok "the phone, same address, same sign-in: served by the pc" || { bad "the phone lost the app: $(phone http://hub:4179/api/snapshot | head -c 200)"; logs; }
[ "$(phone -o /dev/null -w '%{http_code}' http://hub:4179/api/snapshot)" = 200 ] && ok "the phone's cookie works on the new leader (its sign-in was mirrored)" || bad "the phone was signed out"

say "3. the pc hands back to the hub once it is healthy"
t0=$SECONDS
wait_for 120 "the hub leads again" leads hub && ok "handed back to the hub, $((SECONDS - t0)) s later (term $(lease | field .term))" || { bad "never handed back"; logs; }
wait_for 30 "the pc follows again" role_is pc follower && ok "the pc follows again"
wait_for 30 "the phone is served by the hub" snap_from hub && ok "the phone is served by the hub again" || bad "the phone is not served by the hub"

say "4. the hub is saturated"
# A third of a CPU left, and 70 % of what it gets stolen.
docker update --cpus 0.33 "$HC" >/dev/null 2>&1 || docker update --cpu-quota 33000 "$HC" >/dev/null
stat "$HC" 70
t0=$SECONDS
wait_for 180 "the hub hands over" bash -c "docker exec $HC cat /home/user/.local/share/weevils/lead/lease.json | jq -e '.holder == \"pc\" and .why == \"give\"'" && ok "the saturated hub handed over to the pc, $((SECONDS - t0)) s later" || { bad "the saturated hub kept the lease"; logs; }
wait_for 60 "the pc leads" leads pc && ok "the pc leads"
wait_for 60 "the phone still works" snap_from pc && ok "the phone, through the slow hub, is served by the pc" || bad "the phone lost the app while the hub was saturated"
stat "$HC" 0
docker update --cpus 0 "$HC" >/dev/null 2>&1 || true

say "5. never two leaders"
kill "$watch_pid" 2>/dev/null
if [ -s "$work/split" ]; then bad "both cores said they led: $(head -3 "$work/split")"; else ok "never two cores leading at once (checked every half second)"; fi
docker exec "$HC" grep -a '\[lead\]' /tmp/core.log | grep -E 'starts as|steps down|becomes leader|handing over' | sed 's/^/  hub: /' | tail -n 12
docker exec "$PC" grep -a '\[lead\]' /tmp/core.log | grep -E 'starts as|steps down|becomes leader|handing over' | sed 's/^/  pc:  /' | tail -n 12

if [ "$fails" = 0 ]; then printf '\n\e[42m PASS \e[0m\n'; else printf '\n\e[41m FAIL (%s) \e[0m\n' "$fails"; exit 1; fi
