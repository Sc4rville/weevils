# The Mac install, checked on GitHub's macOS runners

`.github/workflows/mac-install.yml` runs `test/macos/fresh-install.sh` on a clean `macos-latest` (Apple Silicon) and
`macos-15-intel`, on every push to `next` and `ci/mac-*`, and by hand (Actions → mac-install → Run workflow: this
branch's code, or the released code from the public address). The repository is public, so these runners cost nothing.

## What it does

1. Renames away every `node`, `npm` and `npx` of the runner: the line runs as on a new Mac, with a fresh Terminal's
   PATH and no CI variables.
2. Fills the home folder with bait, first of all and at least two minutes before any watch starts: files in Music,
   Pictures, Documents (a git project), Desktop, Downloads, Movies, Apple's caches, two Claude Code conversations
   opened in the home folder and in Documents, and 800 files of the same age kept for planted reads. A person's files
   are old: eslogger never showed a read of files made just before it started (0 of 4 000, 2026-12-11), so reads of
   aged files are measured (« N of M reads of files made before the watch »).
3. Starts three watches: Endpoint Security (`eslogger`: every open, listing, stat and access check, with its process) and
   tccd's log (every permission request). eslogger has no path filter: its whole stream goes through
   `test/macos/es-filter.mjs`, which keeps the lines under the home folder's watched places and counts what Endpoint
   Security lost (a client that falls behind loses events silently; the gaps in their sequence numbers tell how many).
   The gaps are not the reader nor eslogger falling behind (2026-12-11, `test/macos/es-bench.sh`, both runners): one
   client per event type loses more than one for all (16 % against 7 %), a raised priority or a disk sink changes
   nothing, and an eslogger subscribed to opens alone, 0.2 s behind and nearly idle, still showed 58 % of its opens as
   gaps. The kernel drops them before eslogger gets them; the summary names the programs around the biggest gaps.
   Lookups are left out: eslogger fell minutes behind with them and missed reads (2026-12-10, both runners). A canary,
   a new file in Pictures written and read every second until its event comes through (3 minutes at most), proves the
   watch live before the line starts; then one every 20 s measures it through the install (« N of M canary reads
   seen »), and a last one drains what eslogger still holds before it stops. The third: the kernel's sandbox reports
   in the unified log (`subsystem == "com.apple.sandbox.reporting"`), for the per-process witness below.
4. Runs the public line, `curl -fsSL <address> | sh -s -- --no-link`. The address is a local copy of the setup service
   (`test/macos/get-service.mjs`) serving this commit, signed with a throwaway key it pins in the script, so `next` is
   tested before a release; the script itself is the production one. `--no-link` keeps the runner from claiming a
   phone address on the official relay at each run (the `link` input turns it back on).
5. Once the service answers, traces it process by process, in this CI copy only: its launchd agent is given again with
   its command under `sandbox-exec -f` and a Seatbelt profile (`test/macos/seatbelt-watch.mjs`) that allows
   everything and reports each read under the protected places, `(allow file-read* (with report) (subpath …))`. Every
   process the service starts inherits it, and the kernel checks each read in the process itself: no queue to drop
   from. Its first process starts the planted reads as its own child (an aged file read every 20 s) and then becomes
   the service. A probe on both runners (`test/macos/trace-probe.sh`, 2026-12-11) found: reports come for opens,
   reads, stats, listings and extended attributes, with `-f` and `-p`, from a launchd job too; `access()` never
   reports; a sandbox inside this one fails on the Intel runner (`sandbox_apply: Operation not permitted`). So the
   install line is not run under it (Homebrew sandboxes its own steps), and what the service did before the restart
   and the line itself are only in eslogger's, partial, watch.
6. Checks, each PASS or FAIL in the run's summary:
   - the install completes, the installer's summary says ok, it opens the app in the browser;
   - the service answers on its port within a minute; `weevils-service status` and its logs are clean;
   - weevils runs on its own Node.js;
   - the onboarding's first screen loads (headless Chrome, a phone-sized screenshot);
   - after five minutes on its own: no consent recorded, nothing of the conversations in the weevbook or a vault;
   - no open, read, stat or listing of Music, Downloads, Desktop, Documents, Pictures, Movies or the private parts of
     `~/Library` by weevils' service or anything it runs, after the Connect step too (the Seatbelt trace): PASS only
     when every planted read showed and no other did; PARTIAL when the witness is not proven live;
   - the same for the whole Mac, install included (`test/macos/file-watch.mjs` on eslogger's trace; Apple's daemons
     and the check's browser are listed, not counted); when eslogger lost events or still held some when it stopped,
     a clean trace is PARTIAL, not PASS, and the summary says how many (it always loses some on these runners);
   - no permission request from weevils in tccd's log (`test/macos/tcc-watch.mjs`).
7. Uploads the evidence: screenshot, logs (access code masked), both file-access reports, the Seatbelt profile.

## What it cannot prove

- **The permission popups themselves.** Runners have SIP off and broad grants: macOS shows no TCC dialog there, so the
  check is on the reads that would cause one. A dialog only shows on a real Mac (`scripts/mac-permissions.sh`).
- **Gatekeeper and quarantine.** The line downloads with curl, which sets no quarantine flag; a file downloaded by a
  browser and opened from Finder goes through Gatekeeper, which runners do not reproduce.
- **A Mac without Homebrew, the sudo password, the Command Line Tools dialog.** Runners have Homebrew, Xcode and sudo
  without a password.
- **A read during the install itself, or by an `access()` check,** for certain: only eslogger sees them, and it
  drops events.
- **The person's own Claude login** (a browser sign-in) and anything after the onboarding's first screen.
- **The phone's address** through the relay, unless the run asks for it.
