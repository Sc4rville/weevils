# The Mac install, checked on GitHub's macOS runners

`.github/workflows/mac-install.yml` runs `test/macos/fresh-install.sh` on a clean `macos-latest` (Apple Silicon) and
`macos-15-intel`, on every push to `next` and `ci/mac-*`, and by hand (Actions → mac-install → Run workflow: this
branch's code, or the released code from the public address). The repository is public, so these runners cost nothing.

## What it does

1. Renames away every `node`, `npm` and `npx` of the runner: the line runs as on a new Mac, with a fresh Terminal's
   PATH and no CI variables.
2. Fills the home folder with bait: files in Music, Pictures, Documents (a git project), Desktop, Downloads, Movies,
   Apple's caches, and two Claude Code conversations opened in the home folder and in Documents.
3. Starts two watches: Endpoint Security (`eslogger`: every open, listing, stat and access check, with its process) and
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
   seen »), and a last one drains what eslogger still holds before it stops.
4. Runs the public line, `curl -fsSL <address> | sh -s -- --no-link`. The address is a local copy of the setup service
   (`test/macos/get-service.mjs`) serving this commit, signed with a throwaway key it pins in the script, so `next` is
   tested before a release; the script itself is the production one. `--no-link` keeps the runner from claiming a
   phone address on the official relay at each run (the `link` input turns it back on).
5. Checks, each PASS or FAIL in the run's summary:
   - the install completes, the installer's summary says ok, it opens the app in the browser;
   - the service answers on its port within a minute; `weevils-service status` and its logs are clean;
   - weevils runs on its own Node.js;
   - the onboarding's first screen loads (headless Chrome, a phone-sized screenshot);
   - after five minutes on its own: no consent recorded, nothing of the conversations in the weevbook or a vault;
   - no open or listing of Music, Downloads, Desktop, Documents, Pictures, Movies or the private parts of `~/Library`
     by weevils or anything it runs (`test/macos/file-watch.mjs`; Apple's daemons and the check's browser are listed,
     not counted); when eslogger lost events or still held some when it stopped, a clean trace is PARTIAL, not PASS,
     and the summary says how many;
   - no permission request from weevils in tccd's log (`test/macos/tcc-watch.mjs`).
6. Uploads the evidence: screenshot, logs (access code masked), the file-access report.

## What it cannot prove

- **The permission popups themselves.** Runners have SIP off and broad grants: macOS shows no TCC dialog there, so the
  check is on the reads that would cause one. A dialog only shows on a real Mac (`scripts/mac-permissions.sh`).
- **Gatekeeper and quarantine.** The line downloads with curl, which sets no quarantine flag; a file downloaded by a
  browser and opened from Finder goes through Gatekeeper, which runners do not reproduce.
- **A Mac without Homebrew, the sudo password, the Command Line Tools dialog.** Runners have Homebrew, Xcode and sudo
  without a password.
- **The person's own Claude login** (a browser sign-in) and anything after the onboarding's first screen.
- **The phone's address** through the relay, unless the run asks for it.
