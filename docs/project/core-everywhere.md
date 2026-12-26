# The core on every machine, one leader

## Vault election and recovery · 23 December 2026 · D-90

### Automatic activation on the second connection · D-94

Users who enabled encrypted backup on GitHub and use the weevils relay add a machine in Connections. The second machine needs only the installation line. The first machine needs GitHub access to grant a deploy key for the existing vault. No inbound SSH server, VPN or extra system password is needed. A private or custom URL stays as chosen. The original SSH design remains available separately.

1. An unused invitation expires in one hour. Opening Connections or copying a line cannot start an election. When an older installer assigned a temporary tunnel or a public IP address under `sslip.io`, preparing the invitation first obtains a portable relay address. The app announces a changed link through its normal phone notification.
2. With the one-time exchange complete, the installer builds both apps and checks its own access to the vault. Only that member can poll for activation. A spent code allows up to three hours for installation, including compilation on Intel Macs.
3. The first machine keeps serving. A worker packs an encrypted snapshot and publishes it together with a **held** lease, comparing both refs against absence. A lost reply can only be resumed for an exact initial commit recorded locally. A different fleet or an unreadable vault stops the join.
4. After readback and renewal, the first machine saves the election settings, starts renewals and write protection in place and publishes intervening edits. The second machine verifies every encrypted pack, restores journals, prepares projects and starts as a follower. Installation is reported separately from liveness.

The new leader uses the same outbound relay handle and phone login. Fresh servers and laptops use this route by default. An explicit `WEEVILS_LEAD=0` or `WEEVILS_LEAD_VAULT=0` keeps the legacy mode.

**Gaps in the original design**

- Losing the hub also lost the election witness and often the phone's route to the app.
- A live mirror needed an existing follower. It missed memory in config and could miss the last writes. The conversation vault could not restore the core.
- A secondary install could skip both app builds, GitHub CLI and Codex. A relay address did not provide an SSH server.

**How it works**

GitHub holds the lease and a complete encrypted snapshot in the existing vault, as described in [07-vault](../spec/07-vault.md). One signed-in machine can run alone. Every machine needs vault access. Loss of GitHub stops leadership.

An empty holder exists only after an explicit first seed. Otherwise the candidate must observe the same lease commit for at least 40 seconds by its own monotonic clock. It restarts, checks the expected commit, authenticates the state, installs it before opening the stores, then claims by comparing the old tip. Only a successful claimant starts leader work. Restarts begin as followers. At the defaults, the leader renews every 10 seconds and steps down after 25 seconds without success. A stale writer cannot publish even under a reused machine name. Keep the timing defaults consistent everywhere.

The leader alone opens outgoing connections to the configured relay or pair of relays. Each independent endpoint uses a different token for the same handle. A managed HTTPS proxy checks GET `/api/lead/door` for 200, forwards the phone Host as the handle on each upstream, and supports WebSocket upgrades and streaming. It must never replay a write. Use an external service for the hostname and keep the relay control endpoints independent of the app machines. The app keeps its existing public URL. No address update happens during a takeover.

The successful JSON mutation responses sent through the main server helper wait for an encrypted checkpoint. A failed checkpoint gives 503, and a local effect may already have occurred. Other writes, including background jobs, are sampled every 30 seconds. This is file recovery, with a SQLite backup including committed WAL data. A process, uncommitted edits, an external side effect, or a job in progress cannot be recovered exactly by this protocol. Agent sign-ins and local API keys stay on each machine.

### Keeping a paired machine online

A follower with an existing reverse SSH link keeps its machine identity, alias and restricted port when it joins the same vault through its original server. New vault-only members receive no SSH permissions. The phone endpoint and the machine link have separate health checks. Only an authenticated response over the latter counts as a working remote computer.

Before moving a phone hostname, update the SSH server and each paired computer. Check that the tunnel has connected once and saved the peer address in the computer’s local weevils config (`ssh-peer`). The server reports its end of the SSH connection, which may be private behind NAT. If the phone name stops accepting SSH, the computer tries that address with the original host key and its own restricted key. Only a successful check can update the alias generated by the installer. The original SSH config is kept beside it. The off switch still wins.

For a link lost before either end was updated, or a peer address unreachable behind NAT, run `weevils-service reconnect <direct-host>` on that computer with a separate address serving the original SSH host. This requires the original pairing and known host key. It leaves the running core alone. Check the computer is online and `weevils run --on <computer> hostname` returns the expected name. The two-machine Docker rehearsal moves the phone name, breaks the established connection and checks both.

### Manual migration for existing custom infrastructure

1. Keep the original service running until every host has the same reviewed build, both app bundles, Node, git, gh, tmux, Claude Code and Codex. Check local sign-ins and verify vault access separately on each. Push project branches and journals first. Check free disk for staging, unpacking and the displaced previous state. Keep a separate recovery copy. Test the Git transport, push sizes and timings on representative data before switching.
2. Reserve the same handle at both independent relays. Store the handles and tokens privately through the service config helper on the original machine. Set `WEEVILS_LINK_HANDLE`, `WEEVILS_LINK_RELAY`, `WEEVILS_LINK_TOKEN`, `WEEVILS_LINK_RELAY_ALT`, `WEEVILS_LINK_TOKEN_ALT` and preserve `WEEVILS_PUBLIC_URL`. Prepare a single automated hostname cutover with a rollback. Do not send tokens through chat, logs or shell history.
3. Quiesce work, stop the original service and keep the other services from writing. Run the following in the reviewed checkout. Export the configured project root to the worker if customized. Seed only once from the authoritative machine, never after loss of a leader.

```sh
export WEEVILS_PROJECTS="$(server/weevils-service config get WEEVILS_PROJECTS)"
node server/lead-vault.ts seed
node server/lead-vault.ts verify
```

4. Verify on every other member with the same project setting. Run `node server/lead-vault.ts join <local-machine-name>` on each other stopped member. Resolve pending projects (exit 3) with local GitHub sign-in and `node server/lead-vault.ts projects`. Check for divergent journals. Do not continue on a failed check.
5. On the original first, then on one follower at a time, apply the following. Preserve the existing identity and optional SSH tunnel. The installer rebuilds and starts the service. Check the original has won before proceeding. Check the public route through each relay before moving the hostname.

```sh
server/weevils-service config set WEEVILS_LEAD_VAULT 1
server/weevils-service config set WEEVILS_WEEVBOOK_HUB 0
server/weevils-service config set WEEVILS_LEAD 1
WEEVILS_JOIN=1 ./install.sh --agent --no-update --dir "$PWD"
curl -fsS -H @"$HOME/.local/share/weevils/local-token" "http://127.0.0.1:$(server/weevils-service config get WEEVILS_PORT)/api/lead/status"
```

6. Keep writes paused through the cutover check. Expect exactly one leader. Check a logged-in phone, a request, a page, memory and a harmless scheduled run on each machine alone. If a check fails, stop all candidates before reverting. Preserve the newest accepted state, reconcile any later work, restore saved settings and the previous route, then start the original alone before rejoining secondaries. Never reseed over an existing vault.

### Adding or replacing a machine

A vault leader can issue the one-time join line without an SSH listener. It adds a per-machine deploy key. The installer brings the tools and both apps, restores journals, clones missing GitHub projects into the first project root and starts a follower. Existing folders are preserved. Private projects need GitHub sign-in on that machine and are retried. Linux needs a supported package manager. On Intel Macs without the required tools, Homebrew must already be available. Existing SSH tunnels still provide remote compute where configured.

After loss of all members, install the same release with the full tools, stop the service, sign in to GitHub and feed the recovery words privately to `weevils weevbook vault restore --core --code-stdin`. It locates the existing vault, verifies all packs and restores the journals and missing projects. Use step 5 with a unique machine name and the same public origin. The first election restores the core, including phone sessions and the relay credentials. No seed or former machine is involved.

### Rehearsal

Run `test/docker/join-vault.sh` and `test/docker/lead-vault.sh`. The latter uses a private network, a bare Git remote, two relay processes, an HTTPS test proxy and disposable app homes. It kills a relay and then the original host immediately after a memory write. It tests takeover, the same cookie, new writes, returning-host fencing and recovery from words after both hosts disappear. Run the latter with `WEEVILS_COPY_LARGE=1` for a 384 MiB archive, a 16 MiB addition, byte comparison and loss of the Git witness. The data is synthetic. The test does not measure GitHub throughput or run paid agents. The mac-install workflow runs the join fixture on hosted Macs.

## Original SSH design

_Design, 2026-12-08. Code: `server/lead*.ts`, `server/weevils-service` (`lease`, the tunnel's forward), `server/join.ts`
(the key's second permitopen). Tests: `server/lead*.test.ts`, `server/join.test.ts`, `test/docker/lead-two-machines.sh`.
On with `WEEVILS_LEAD=1` in the config of every machine of the fleet; off, weevilsd is exactly what it was._

## Why

Until now one machine (the main one, usually a VPS) ran the core: weevboss, For you, automations, the ledger, the app's
state. Every other machine only ran its own sessions and was read by the main one through a reverse SSH tunnel. When the
VPS was throttled by its host (CPU steal 60 to 75 %), the app stuck on « syncing » and the PC could not help: it had no
core of its own to take over, so it showed « offline: read only ».

Now every machine runs the full core. Exactly one leads at a time; the others follow, keep a live copy of the core's
state, and take over when the leader stops answering or is saturated, then hand back.

```mermaid
flowchart TD
  phone[Phone and browser]:::phone --> door[Hub address]:::server
  door ==> lead[Leading core]:::new
  door -. follower passes the app on .-> lead
  lead ==> follower[Following core, asleep]:::new
  witness[Witness on the hub]:::lock --- lead
  witness --- follower
  github[GitHub: repos and the vault]:::cloud --- lead
  github --- follower
```

## Roles

- **Leader**: the only core that acts for the person (weevboss, For you, automations, wake-ups, the app's state, joins).
  It federates every other member as the main machine always did (their sessions, their snapshots).
- **Follower**: what a secondary machine always was (its own sessions, read by the leader), plus a copy of the leader's
  state. It sleeps: no AI call, no loop; one timer that only fires if the leader's beats stop.
- A role is read once, at start (`config.ts` `ORCHESTRATOR`, `REMOTES`): **a role change is a restart** of weevilsd
  (exit 75; systemd, launchd or the background loop start it again within seconds). The tmux sessions of agents are not
  weevilsd's children and live on.

## The lease and its witness (no split brain)

Two machines cannot tell « the other is down » from « the link is down », so neither decides alone. The lease lives in
one place, **the witness**: a file on the hub (`DATA_DIR/lead/lease.json`), changed only under a lock, by
compare-and-swap on its **term**. The hub is the machine the others already reach over SSH (the one they joined); its
sshd answers even when its core is dead or crawling. A member calls it with `weevils-service lease <me> <op>`: through
SSH from a spoke (its joined key's forced command only lets it speak for itself), in-process on the hub.

| Operation | Allowed when | Result |
|---|---|---|
| `take` | the lease is free: nobody, released, or expired for longer than the grace (10 s) | term + 1, held for 30 s |
| `renew` | by the holder at its term | 30 s more |
| `give <to>` | by the holder at its term (a planned move, a saturated leader) | term + 1, held by `to` |
| `release` | by the holder | free at once |

Safety comes from three rules:

1. **A leader stops before its lease can end.** It renews every 10 s and counts its lease from the moment it *asked*
   (30 s − 5 s margin); past that by its own clock, it steps down at once (a fence timer checks every second). A
   follower may only take the lease 10 s after it expired by the witness's clock. One clock decides expiry, the other
   only shortens it: no clock synchronisation needed, only clocks that run at roughly the same rate.
2. **A core leads at start only if the witness says so** (`server/lead-role.ts`, synchronous, before anything starts):
   it holds the lease (renewed) or the lease is free and it was leading or is the main machine. No answer from the
   witness: follower.
3. **The term is the fencing token.** Every beat and every piece of mirrored state carries it. A follower refuses
   anything from a lower term; a leader that hears of a higher one steps down at once.

What this does not cover: a leader frozen for longer than its margin (the whole process stopped) may still finish what
it had in flight when it wakes, before its fence timer runs. The fence timer is due every second, so it runs among the
first callbacks after a freeze; side effects started after it are refused.

## When the lease moves

| Case | What happens | Time |
|---|---|---|
| The leader's core crashes and restarts at once | it still holds the lease: it leads again | a few seconds |
| The leader's core dies and stays down, or its machine hangs | beats stop; after 40 s the follower asks the witness, takes the free lease, puts the mirror in place, restarts as leader | ≈ 45–60 s |
| The leader is saturated (steal > 40 %, load > 2.5 per core, or its event loop stalls > 1 s) for 2 minutes | it hands over: stops acting, sends its last changes, `give`, tells the new leader, restarts as follower | seconds |
| The machine the person prefers (`WEEVILS_LEAD_PREFER`, else the hub) has been healthy for 10 minutes and does not lead | the leader hands back to it, the same way | seconds |
| A planned move (`POST /api/lead/move {to}` on the leader) | the same handover, asked | seconds |
| The hub itself is unreachable (machine down, no network) | nobody can take the lease; a leader that cannot renew steps down; followers keep their sessions and wait | — |

Never twice within 10 minutes, unless saturated. A follower that cannot serve the app (interface not built) never takes
the lease.

## What syncs, and how

GitHub is the shared source for what is big and already has a home there; only the core's own small state goes from
leader to followers.

| What | How |
|---|---|
| The repos | GitHub, as always: each machine clones and pulls its own. Never copied between cores. |
| Conversation history (the weevbook) | the encrypted vault on the person's GitHub (`docs/spec/07-vault.md`), each machine pushes its own. Never mirrored: `weevbook`, `hub.git`, `vault.git` and `checkpoints` stay out. |
| The core's state: `DATA_DIR` minus the above and minus each machine's own files (≈ 700 MB on the author's VPS: ledger, For you, pages, talks, sessions' names, sign-ins…) | **the mirror**: the leader sends what changed to each follower every 30 s, over the members' link |
| The access code and the shared settings (keys, name, public address) | the mirror too: `config/secret`, and `config/env` without each machine's own lines; a new leader reads them as `fleet.env`, which only fills what its own config leaves unset |

Never mirrored, always each machine's own: its local token, its id, its tunnels and their tokens, its tmux, its logs,
its updates, its `lead/` folder (role, mirror, witness).

The mirror is files, compared by size and time: the leader asks a follower once for the list it holds, then sends the
difference, oldest first, 64 MB per push at most, as one gzip of records (path, size, time, mode, bytes; or « gone »).
The follower writes into `DATA_DIR/lead/mirror`, never over its live files. Promotion copies the mirror into place;
`state.json` is merged (this machine's hook table kept, every session title kept); its own files the leader did not
have are moved to `DATA_DIR/lead/displaced/<time>`, never deleted. What the leader wrote in its last 30 s before dying
is lost; a planned or saturated handover sends everything first.

## How the app reaches the leader

Every core that does not lead passes the app's requests (anything without this machine's local token: the phone, a
browser) to the leader, as they came: same cookie, same Host, its address added to `X-Forwarded-For`, never a token of
its own, so the leader trusts them exactly as if they had come straight. Server-sent events and the live-voice
websocket go through as streams. The phone keeps opening the hub's address; whoever leads answers.

The tools of a follower machine (an agent there calling `weevils post`) ask their own core; what only the leader does
is passed on with the leader's local token (members trust each other fully: any of them may lead with all the state).
An automation's jail never gets that.

`GET /api/lead/door` answers 200 only on the leader: a reverse proxy in front can send the app straight there.

## The members' link

The spoke's tunnel to the hub already carries the hub → spoke direction (the reverse forward). It now also carries a
**local forward** from the spoke to the hub's core (`-L 127.0.0.1:<port+20>:127.0.0.1:<hub port>`), allowed by a second
`permitopen` on the spoke's joined key (new joins get it; the hub adds it to older keys at start). The hub gives the
spoke its id, port and local token in its beats; the spoke keeps them in `lead/peers.json` and
`~/.config/weevils/remotes/<hub>.token` (0600). Everything between members goes through that SSH connection: encrypted,
and **no new port anywhere**, least of all on a personal computer.

## Footprint

A follower does what a secondary machine always did, plus: answering a beat every 10 s and writing what the mirror
brings (only what changed). No AI call, no polling. The leader pays for the mirror: a walk of the state's file list every
30 s (≈ 5 000 files) and the bytes that changed.

## Moving to another VPS

1. Install weevils on the new machine and join it to the fleet like any computer (its line from weevboss), with
   `WEEVILS_LEAD=1`. It follows and receives the mirror.
2. Hand it the lease: `POST /api/lead/move {"to": "<new>"}` on the leader (or set `WEEVILS_LEAD_PREFER=<new>`: the
   leader hands back to it on its own once it has been healthy for 10 minutes).
3. Point the domain at the new machine, and make it the hub: the other computers join it (their line), and the old
   VPS is removed. Until then the old VPS stays the witness: retiring it before the others joined the new hub leaves
   them without one (they follow, nobody can take the lease).

Step 3 is not automatic yet: moving the witness and re-joining the spokes to a new hub is the next piece.

## Not built yet

- Moving the witness to another machine, and re-joining spokes to a new hub, in one step.
- Three or more machines where a spoke leads: it reaches the hub through its forward, but the other spokes only through
  the hub, and that relay is not built. Two machines (the author's VPS and PC), any of them leading, are covered.
- weevboss's own Claude conversation (its transcript lives in Claude Code's folder, not in `DATA_DIR`): a new leader
  starts weevboss on a fresh conversation, with the ledger, goals and For you intact.
- A join while a spoke leads is refused (the hub's sshd is where keys are written): the hub must lead.
- The phone's address is the hub's: if the hub machine is gone entirely, nothing answers there (a second address, or
  a reverse proxy with `/api/lead/door` health checks in front of several machines, would fix that).

- A hub starved almost entirely (in the Docker test: 8 % of one CPU shared with busy loops) answers the witness too
  slowly: renewals miss their deadline and leaders step down. Safe (never two leaders), but nobody leads for a while.
  At a third of a CPU with 70 % stolen, as the VPS's host did, the handover works. A lighter witness (no Node start
  per call) is the next improvement.

## Tested

- `server/lead-lease.test.ts`: the witness (one holder among 8 processes racing), the start decision, the SSH path.
- `server/lead-mirror.test.ts`: what is and is not mirrored, older terms refused, promotion without loss.
- `server/lead.test.ts`: two cores over real HTTP: takeover, saturated handover, fencing, the proxy, a planned move.
- `server/join.test.ts`: the key's second permitopen, the witness behind the forced command, `hold`'s `core` line.
- `test/docker/lead-two-machines.sh` (2026-12-08, on the author's VPS, PASS): two Docker machines with real weevilsd,
  sshd and the real tunnel; the hub's core killed (SIGKILL) and kept down: the pc leads 40 s later, the phone keeps its
  address and its sign-in; handed back to the hub 28 s after it returned; the hub saturated (a third of a CPU, 70 %
  steal): handed over in 15 s, the phone served by the pc through the slow hub; both roles checked every half second:
  never two leaders.

## Turning it on

`WEEVILS_LEAD=1` in `~/.config/weevils/env` of the hub and of each other machine, each updated to this version (the
other machines then build the app too, at their next update), then restart weevilsd on the hub first. Off again:
remove the line and restart; the old fixed roles come back (`WEEVILS_ORCHESTRATOR`).

Settings (all optional): `WEEVILS_LEAD_PREFER` (ids, comma-separated), `WEEVILS_LEAD_LEASE_MS`, `_GRACE_MS`,
`_RENEW_MS`, `_MARGIN_MS`, `_SAT_MS`, `_BACK_MS`, `_COOLDOWN_MS`, `_MIRROR_MS`, `_STEAL`, `_LOAD`, `_LAG_MS`.
