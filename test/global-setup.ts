// Un dossier racine par lancement de vitest : chaque fichier de test y prend son HOME jetable (setup-env.ts), et tout
// part à la fin, même les fichiers entièrement sautés (dont afterAll ne tourne pas).
//
// The same root is the run's TMPDIR: every os.tmpdir() of the tests, of the server code they drive and of the processes
// they spawn (mktemp honours TMPDIR) lands inside it, so whatever a test forgets to remove goes with the root. On a
// machine where /tmp is a tmpfs (RAM), a suite that left its folders behind filled it in a few days (2026-11-30:
// 121 000 entries, every command failing).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const HOUR = 3_600_000

// Prefixes the suite's own folders had before the run's root existed (and still have in a checkout on an older
// commit). Matched with exactly mkdtemp's 6 random characters after them, so nothing of the server's runtime
// (wv-compare-, weevils-guest-…), of Claude Code (claude-<uid>) or of any other program is ever taken.
const LEGACY = [
  'agent-api', 'agent-keys', 'askf', 'asks-waiting', 'auto-author', 'auto-env', 'auto-runs', 'auto-sessions', 'auto-source',
  'boss-burst', 'boss-ledger', 'boss-live', 'boss-origins', 'boss-presentation', 'boss-turns', 'boss-view', 'boss-warm',
  'cli', 'cli-cwd', 'codex-names', 'connector', 'connector-http', 'cost', 'curator', 'editorial', 'editorial-store',
  'fake-fish', 'fake-gh', 'fake-npm', 'feed-loc', 'foryou', 'foryou-decisions', 'fy-old', 'fy-pad', 'fy-poster', 'fy-posts',
  'fym', 'fyn', 'gentle-gc', 'get-backfill', 'get-bundle', 'get-stats', 'heavy-jobs', 'heavy-shims', 'heavyq', 'home',
  'intents', 'join', 'join-home', 'keys', 'lab-data', 'ledger-evidence', 'live-themes', 'mail-optin', 'markdown-edit',
  'markdown-http', 'mem', 'modes', 'mothers', 'npx-nocurl', 'optimizers', 'optimizers-manifest', 'projects',
  'provider-health', 'pump', 'push-policy', 'recorded-wrapper', 'reservoir', 'results', 'return-relay', 'reviewed', 'roots',
  'says', 'session-env', 'setup-provider', 'setup-welcome', 'sleep', 'svc-home', 'tc', 'tempo-intake', 'tg', 'thread-photos',
  'title-locale', 'voices', 'wakeups', 'weevbook-engines', 'weevbook-lease', 'weevbook-lease-cfg', 'weevbook-raw-cfg',
  'weevbook-sync', 'weevbook-vault', 'weevils-ck', 'weevils-devices', 'weevils-e2e', 'weevils-e2e-cfg', 'weevils-hints',
  'weevils-hub', 'weevils-run', 'weevils-site', 'weevils-threads', 'weevils-threads-cfg', 'wv-accounts', 'wv-away',
  'wv-background', 'wv-band', 'wv-boss-door', 'wv-bridge', 'wv-bring', 'wv-captures', 'wv-claude-logged', 'wv-claude-login',
  'wv-code', 'wv-coordinate', 'wv-cut', 'wv-db', 'wv-diagram-test', 'wv-dict', 'wv-hook', 'wv-http-outbox', 'wv-inbox',
  'wv-join', 'wv-launchd', 'wv-life', 'wv-link', 'wv-long', 'wv-machine-claude', 'wv-mail', 'wv-mail-scan', 'wv-offline',
  'wv-origin-invalid', 'wv-origins', 'wv-out', 'wv-outbox', 'wv-pages', 'wv-pkg', 'wv-progress', 'wv-quiet',
  'wv-recursive', 'wv-relay', 'wv-secondary', 'wv-seen', 'wv-test', 'wv-tport', 'wv-tr', 'wv-transcripts', 'wv-untrust',
  'wv-update', 'wv-webbusy', 'yf',
]
const LEFTOVER = new RegExp(`^(${LEGACY.map((p) => p.replace(/[.-]/g, '\\$&')).join('|')})-[A-Za-z0-9]{6}$`)

/** Removes the suite's leftovers older than an hour from `dir`: runs killed before their teardown, older checkouts.
 *  Only this user's, only names the suite makes; a run in progress (younger than an hour) is left alone. */
export function sweepLeftovers(dir: string, now = Date.now()): number {
  const uid = process.getuid?.()
  let names: string[]
  try {
    names = fs.readdirSync(dir)
  } catch {
    return 0
  }
  let removed = 0
  for (const name of names) {
    if (!LEFTOVER.test(name)) continue
    const file = path.join(dir, name)
    try {
      const st = fs.lstatSync(file)
      if ((uid !== undefined && st.uid !== uid) || now - st.mtimeMs < HOUR) continue
      fs.rmSync(file, { recursive: true, force: true })
      removed++
    } catch {
      // Gone already, or not ours to remove: the next run tries again.
    }
  }
  return removed
}

export function setup() {
  const tmp = os.tmpdir()
  sweepLeftovers(tmp)
  const root = fs.mkdtempSync(path.join(tmp, 'wv-test-'))
  process.env.WEEVILS_TEST_ROOT = root
  process.env.TMPDIR = root
}

export function teardown() {
  if (process.env.WEEVILS_TEST_ROOT) fs.rmSync(process.env.WEEVILS_TEST_ROOT, { recursive: true, force: true })
}
