# A first message, all the way to For you

From a trusted checkout on Linux with Node 22, Docker, git, and signed-in Claude Code and ChatGPT subscriptions:

```sh
npm run journey
```

This opt-in test consumes subscription usage. It has no API-key path. It runs both channels even if the first is red. Select just one with `npm run journey -- release` or `npm run journey -- next`. Exit 1 means at least one failure. Neither the unit suite nor a push starts it.

1. An empty Ubuntu 24.04 container gets curl, certificates and sudo. Run the public line from tryweevils.com with the documented local-only and no-update options. For next only, select the published /next/ bundle and matching verification files in that bootstrap. Check its installed source against GitHub before sending credentials. A lagging channel fails here. The release follows main, so a newer release cannot count as a rerun of an older tag.
2. Install optional Codex as the installer suggests, copy only the current subscription access data through stdin and use the app's connection actions. Existing CLI sign-ins stand in for interactive browser approval. No refresh credential, payment key, account configuration, browser profile or conversation history crosses over.
3. Use the installer's printed link to obtain a device cookie, then send through the same HTTP endpoint and delivery key as the app. A new numbered challenge must get the right Claude answer after the user turn.
4. Ask weevboss to start a Codex session. Require a fresh worker with the brief, the expected local file, its verbatim answer, and a new visible result from that session in the English For you feed. A batch reference, parenthesized order number and condition must all survive in the expanded result. A generated summary can independently recover some of them. These are separate observations on one card. A greeting, a dispatch acknowledgement or a file alone cannot pass.

This covers the app API, not visual layout, QR scanning, a public relay or physical phone connectivity. Each machine has its own filesystem, network, processes and tmux. No mounts or published ports. The driver removes its container on exit and the container self-destructs after 30 minutes if the driver vanishes. Raw output stays private. An expired or nearly expired subscription fails closed.

## Remote Docker and one nightly post

Set `JOURNEY_MACHINE` to a paired machine and `JOURNEY_SSH` to its already verified SSH destination, in the environment or as two lines in `~/.config/weevils-journey/runner`. The two must name the same Docker host. Creation uses `weevils run --on`. The driver checks the full container ID before streaming data over noninteractive SSH with strict host-key checking. The Docker host must allow docker directly or via passwordless sudo.

`npm run journey -- --post` adds a single English For you post with a checkpoint excerpt. `bash test/journey/nightly.sh` installs a reviewed copy as a user timer at 02:15 UTC. Reinstall after reviewing changes. Stop with `systemctl --user disable --now weevils-journey.timer`.

## Mac

[Manual job template](../../docs/ci/mac-journey.yml) uses the same phone test on a fresh GitHub-hosted Mac. Leave inactive until a maintainer can restrict a protected environment to reviewed next runs with required approval and supply a short-lived access-only pair as the environment secret JOURNEY_ACCESS (the JSON shape returned by subscriptions). Remove it after use. Never set repository-wide credentials or run this in the normal Mac workflow, which captures processes, logs and artifacts. No real Mac sign-in is implied by a passing installer smoke test.
