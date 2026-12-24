import type { RequestOrigin } from '../shared/api.ts'
import { beforeOf } from './older.ts'
import { MODES, readEvent, type Mode as SuggestionMode } from './reply-suggestions.ts'
import { filterJson, sendJson } from './http-json.ts'
import { redactsFor, SecretVault } from './secret-redact.ts'
import { LiveEvents } from './draft-stream.ts'
import { collectionReaders } from './page-collections.ts'
import { markdownFileRoutes } from './markdown-files.ts'
import { proposeThinkLayout } from './think-ai.ts'
import { ThinkStore } from './think.ts'
import { previewTarget } from './preview-target.ts'
import { openSiteFile, siteFile, siteKey, siteKeyOk } from './site.ts'
import { loadTokens, saveTokens as saveDeviceTokens } from './device-tokens.ts'
import { SessionStarts } from './session-starts.ts'
import { Outbox, OutboxError } from './outbox.ts'
import { executeOutbox, originOf, outboxRoute } from './outbox-http.ts'
import { CaptureTokens, CAPTURE_TTL_MS } from './capture-tokens.ts'
import { bossDoor } from './boss-door.ts'
import OM from './i18n/outbox.ts'
import { rawEngineeringNotice } from '../shared/feed-text.ts'
import FY from './i18n/foryou.ts'
// weevilsd : API + flux temps réel pour l'app, et récepteur local des hooks Claude Code.
// Lancer : node server/index.ts (Node 22, TypeScript natif).

import { execFile, spawn } from 'node:child_process'
import { Awake, followLauncher, macGuarded } from './platform.ts'
import { TunnelFollower, waitServed } from './tunnel-link.ts'
import { StableAddress } from './stable-address.ts'
import { retireTunnel } from './tunnel-retire.ts'
import { claimSetup } from './get-claim.ts'
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { firstMember, VaultFleet } from './lead-vault.ts'
import { LEAD, VAULT_FLEET, fleetTicket, CLAUDE_DIR, CODEX_DIR, CONFIG_DIR, CONFIG_FILE, DATA_DIR, MADE_PAGES_DIR, DIST_DIR, NEXT_DIST_DIR, HOME, HOOK_PORT, HOST, INBOX_DIR, KILL_AFTER_MS, MACHINE, ORCHESTRATOR, ORCH_DIR, PORT, PROJECTS_DIR, PROJECT_ROOTS, PUBLIC_URL, setPublicUrl, WEEVBOOK, WEEVBOOK_DIR, CONNECTOR, WEEVBOOK_HUB, THREADS, VAULT_DEPLOY_KEY, VAULT_KEY_FILE, VAULT_STAGING, vaultRemote } from './config.ts'
import { openaiKey, transcribe } from './transcribe.ts'
import { addChunk, clip, cue, finishUpload, logMarks, newShortcutToken, shortcutAuthed, shortcutToken, speakStream, voiceTurn } from './voicepipe.ts'
import { cartesia, cartesiaVoices, claudeAvailable, haiku, ledger, relay as modelRelay, smart } from './fast.ts'
import { CostOptimizer, RUN_EVERY_MS as COST_EVERY_MS } from './cost.ts'
import CostM from './i18n/cost.ts'
import { Weevils, isTestBrief, joinContext, withFiles } from './core.ts'
import { uiChoice, uiDirs, UI_COOKIE } from './ui-choice.ts'
import { lang, requestLang, withLang, setLang, tr, withInstallLang, user, installationLang } from './i18n.ts'
import M from './i18n/api.ts'
import PM from './i18n/pages.ts'
import P from './i18n/push.ts'
import V from './i18n/voice.ts'
import S from './i18n/setup.ts'
import CoreM from './i18n/core.ts'
import { LoadSampler, tipRoutes } from './tips.ts'
import { Hints, hintRoutes } from './hints.ts'
import { softwareRoutes, softwareCatalog } from './softwares.ts'
import { SiteProxy, withMarker } from './site-proxy.ts'
import { localSites, runningSites } from './project-sites.ts'
import type { LocalSite, RunningSites } from '../shared/sites.ts'
import { appWriteAllowed, browserSafe, clientAddress, configureLocalAuth, flagOnly, isLocal, localTokenProblem, parseLocalToken, trustedFrom, trustedSource } from './http.ts'
import { startMailBridge } from './mailbridge.ts'
import { resetAuthors, setExtraAuthors, signAs, threadAuthor } from './authors.ts'
import { explain, grepRepo, readExplain } from './explain.ts'
import { brief, detail as infraDetail, listDir, readAny, startInfra } from './infra.ts'
import { DownloadMirror, downloadsText, fetchText, localList as downloadsLocal, sendLocal as sendDownload } from './downloads.ts'
import { jailedAllowed, jailedPeer, ownPeer, sameUserPeer } from './jail-peer.ts'
import { answer as machineClaude } from './machine-claude.ts'
import { Hub, hubRoutes, Runner, runnerRoutes } from './heavy/jobs.ts'
import { runHere, runText, runWait } from './run-on.ts'
import { refreshCommands } from './cli-refresh.ts'
import { installShims } from './heavy/shims.ts'
import { setMoneyLeft, setPersonal, setSessionShims } from './mux.ts'
import { loginLimiter } from './login-limit.ts'
import { startDiskUsage } from './disk-usage.ts'
import { anchorFor, entries as spendEntries, logCalibration, summarize } from './spend.ts'
import { MoneyCap } from './money-cap.ts'
import { capHere } from './machine-cap.ts'
import { MAX_MONEY_CAP_USD } from '../shared/models.ts'
import { claudeQuota, claudeWindows, codexQuotaFor, quotas, rate as tokenRate, today as usageToday } from './usage.ts'
import { Relay, defaultDeps } from './relay.ts'
import { ClaudeAccounts, accountsOn, defaultRoot, setAccounts, MAIN } from './claude-accounts.ts'
import { BossProviderRouting } from './boss-provider-routing.ts'
import { BOSS_TURNS } from './boss-turns.ts'
import { readQuotaContinuity } from './quota-continuity.ts'
import { ProviderHealth } from './provider-health.ts'
import { codexLogged, preferredTool, providerStatus, setProviderRoute } from './provider.ts'
import { aiAllowed, engineOn, switchedOff, takeFromMain } from './ai-consent.ts'
import { EngineError, chooseEngine } from './boss-engine.ts'
import type { InfraDetail, MachineBrief, MachineFacts, Reach, TokenRate, UsageToday } from '../shared/infra.ts'
import { facts } from './discover.ts'
import { applyKeys, factoryRoutes, factoryView, keysOff, readMeter, talkContext, type FactoryDeps } from './your-factory.ts'
import { Talks, talksRoutes } from './talks.ts'
import { TalkModel } from './talk-model.ts'
import { talkMaterial } from './talk-material.ts'
import { docsExcerpt, gatherFacts } from './talks-facts.ts'
import { docsDigest, talkContext as talkDigest } from './talks-context.ts'
import type { Facts } from './talks-scout.ts'
import type { ForYouItem } from '../shared/foryou.ts'
import { outcomeWriter } from './talk-outcomes.ts'
import { Setup, installPlan, personalHere, shellEnv, which, writeConfig } from './setup.ts'
import { health as updateHealth, installReport, readState as updateState, request as requestUpdate, setMode as setUpdateMode, STARTED_AT as UPDATES_SINCE, stuckNotice, questionNotice, updateInfo, updateOp, updaterPath, watchUpdater, isUpdateOp, type UpdateAsk } from './updates.ts'
import { autoReapply, memoFile as reapplyMemoFile, readMemo as readReapplyMemo, reapplyOf, startReapply, type ReapplyDeps } from './reapply.ts'
import { versionLabel } from '../shared/updates.ts'
import { whatsNew } from './whats-new.ts'
import { followAsk } from './ask-follow.ts'
import { agentsChoice, isAgentMode } from './agent-modes.ts'
import { askPermissions } from './agent-launch.ts'
import { isBrick, isSecretName, isSetupKey, type Device } from '../shared/setup.ts'
import { Memory, memoryRoutes } from './memory.ts'
import { ledgerRoutes } from './boss-ledger-http.ts'
import { weevilRoutes } from './weevil.ts'
import { Optimizers, optimizerRoutes } from './optimizers.ts'
import { Sleep } from './sleep.ts'
import { ThemePref } from './theme-pref.ts'
import { CUSTOM_DIR, customLayer } from './custom-layer.ts'
import { ForYou, foryouRoutes, type MachineState } from './foryou.ts'
import { docsRoutes, projectDocs } from './project-docs-http.ts'
import { ForYouNumbers } from './foryou-numbers.ts'
import { ATTACH_BODY, photoSource, relayAttachment, serveAttachment } from './attachments.ts'
import { LinkIcons, iconHeaders, pageMark } from './link-icons.ts'
import { Captures } from './captures.ts'
import CapM from './i18n/captures.ts'
import { MediaShelf } from './foryou-media.ts'
import { Curator } from './foryou-curator.ts'
import { Voices, voiceParam } from './foryou-voice.ts'
import { geminiKey, liveUpgrade, sameOrigin } from './live.ts'
import { changedPieces, KEY_RE as PAGE_KEY_RE, PageRefused, Pages, setSiteMark } from './pages.ts'
import { PageBand, pageData, readStylesheet, themeCss } from './page-band.ts'
import { MISC } from './projects.ts'
import { appPageHash, pageLink, pagePath } from '../shared/pages.ts'
import { Proposals } from './proposals.ts'
import PRM from './i18n/proposals.ts'
import type { MachineLoad } from '../shared/tips.ts'
import { Bring, realGit } from './bring.ts'
import { cloneHere, CloneError } from './repo-clone.ts'
import { HubSync, checkpointHook } from './weevbook/hub.ts'
import { keepOnConsent } from './weevbook/keep.ts'
import { syncProgress } from './sync-progress.ts'
import { Lab } from './lab.ts'
import { startVaultPusherWhenSet } from './weevbook/vault.ts'
import { ghRunner, shareVault } from './weevbook/vault-github.ts'
import { vaultHere } from './weevbook/vault-cli.ts'
import { vaultSource } from './weevbook/vault-raw.ts'
import { Connector, reposUnder } from './connector/tools.ts'
import { Join, joinRoute, remotesIn, widenJoinKeys } from './join.ts'
import { Lead, leadRoute, membersFrom } from './lead.ts'
import { remoteTokenFile } from './remotes.ts'
import { newProjectFolder } from './project-folder.ts'
import { ConnectorAuth, codeFingerprint } from './connector/oauth.ts'
import { baseOf, connectorHttp } from './connector/http.ts'
import { DirectConnector } from './connector/direct.ts'
import { connectorTrace } from './connector/trace.ts'
import { fileLog } from './connector/log.ts'
import { THREAD_LINK_RE, threadPage } from './connector/thread-page.ts'
import type { ConnectorHost } from './connector/agents.ts'
import { AgentKeyStore, AGENT_KEY_FILE } from './agent-keys.ts'
import { agentHttp, agentKeyRoutes } from './agent-api.ts'
import { startThreads, threadsRoutes, type ThreadsApp } from './threads-app.ts'
import { startMoves } from './moves-app.ts'
import { addedThemesIn, liveThemesReader } from './live-themes.ts'
import { validTz } from './auto-time.ts'
import { chooseTz, noteDeviceTz, tzState, userTz } from './user-time.ts'
import { avatarFile, isAuthor, refreshGithubAvatar } from './own-column.ts'
import { ownFileList, ownOverview, readOwnFile, type OwnDirs } from './own-files.ts'
import { releaseNotes, type ReleaseNotes } from './release-notes.ts'

// Under weevils' launcher on a Mac (server/weevils-launcher.c): never a server left behind if the launcher is killed
// outright (launchd's SIGKILL), holding the port the next start needs. Not passed on to anything this server starts.
followLauncher(process.env.WEEVILS_LAUNCHER_PID)
delete process.env.WEEVILS_LAUNCHER_PID

const w = new Weevils()
// Claude Code's one-time warning about running without prompts follows the choice from the start: an install that
// never chose runs its agents on their own (server/agent-launch.ts), and the warning would stop their first session.
try {
  followAsk(askPermissions(), { writeConfig, keepSkip: w.modes.anyAuto() })
} catch (e) {
  console.error(`[agents] ${(e as Error).message}`)
}
// The heavy-job queue (server/heavy): the stand-ins that send the sessions' tests and builds through it, first in the
// PATH of every session started from now on; the runner that takes jobs from the user's other machines; on the main
// machine, the hub that sends a busy machine's jobs to an idle one.
// Someone's own computer: its sessions run gently (server/gentle.ts); read once, in the background.
setPersonal(personalHere)
personalHere()
void installShims({ dataDir: DATA_DIR, repo: path.resolve(import.meta.dirname, '..'), port: PORT }).then(setSessionShims)
// The `weevils` command and the session hook in ~/.local/bin, brought up to date with this server (server/cli-refresh.ts).
{
  const fresh = refreshCommands({ repo: path.resolve(import.meta.dirname, '..'), port: PORT, hookPort: HOOK_PORT })
  if (fresh.length) console.log(`[commands] refreshed: ${fresh.join(', ')}`) // i18n-ignore: server log
}
const jobsTrusted = (req: http.IncomingMessage) => isLocal(req) && !jailedPeer(req.socket)
/** A secondary machine hears the main one over their link (a local call, never from a jail): what the person did there. */
const fromMainMachine = (req: http.IncomingMessage) => !ORCHESTRATOR && isLocal(req) && !jailedPeer(req.socket)
const runner = new Runner()
const hub = new Hub({
  remotes: () => w.remotes,
  name: (id) => w.snapshot().machines.find((m) => m.id === id)?.name ?? id,
  share: () => w.factory.shareJobs !== false,
  off: () => w.factory.machinesOff,
})
// Your factory: API keys turned off stay out of the environment from the start (server/your-factory.ts).
applyKeys(keysOff(w.factory), CONFIG_FILE)
const sourceAuthor = (id: string) => threadAuthor(id, source => w.store.get(source), w.bossConversation(), ORCH_DIR)
/** A signed brief's spoken line: the sender's own (`weevils send|new --say`), else asked of the cheap model at once. */
const saysFor = (text: string, say: unknown) => (typeof say === 'string' && say.trim() ? w.says.given(text, say) : w.says.want(text))
// Bring your conversations (server/bring.ts): another computer's Claude Code and Codex conversations, resumed here.
const bring = new Bring({
  home: HOME, projectsDir: PROJECTS_DIR, roots: PROJECT_ROOTS, claudeDir: CLAUDE_DIR, codexDir: CODEX_DIR,
  codexHome: path.dirname(CODEX_DIR), dataDir: DATA_DIR, git: realGit, remotes: () => w.remotes, bump: () => w.bump(),
})
w.store.broughtAt = bring.broughtAt
// Shared downloads (server/downloads.ts): each connected machine's new downloads, copied to ~/Downloads/<machine>/ here.
const downloads = new DownloadMirror({ home: HOME, dataDir: DATA_DIR, remotes: () => w.remotes, log: (l) => console.error(l) })
downloads.start()
w.start()
let threadsApp: ThreadsApp | null = null
let moves: ReturnType<typeof startMoves> | null = null
// The weevbook, in shadow (docs/spec, step 1): on unless WEEVILS_WEEVBOOK=0. It reads the same session files as the
// app, on its own timer, and changes nothing the app shows or does. Consent first (weevbook/consent.ts, 2026-12-04):
// it copies nothing until the person said yes in the app (step 2 of the pass, or /#do=sync), then exactly what they
// chose, and its first import takes that, once, in a low-priority process; before that, nothing runs and nothing is
// logged. An install that kept its conversations before (a vault, a hub) is taken as a yes. With a vault (WEEVILS_VAULT, or the
// remote `weevils weevbook vault setup` saved), the threads are encrypted and pushed to it as their refs move; a vault
// set up while weevilsd runs (weevboss does it in its chat, a join brings it) starts being pushed within a minute.
// With a hub (WEEVILS_WEEVBOOK_HUB, step 2): each turn's code is checkpointed, threads and checkpoints are pushed to the
// hub every 20 s, and the main machine steals the leases of machines gone silent. Nothing shows in the app either.
// With a vault (07-vault.md, step 3) the code is checkpointed too, and the pusher sends the raw lines, slim, and the
// checkpoints, encrypted. With neither, no checkpoint is taken and nothing leaves, as before.
if (WEEVBOOK) {
  const sessions = path.join(DATA_DIR, 'weevbook-sessions.jsonl')
  const vaultOn = process.env.WEEVILS_VAULT?.trim() !== '0'
  const takeCheckpoint = checkpointHook({ dataDir: DATA_DIR, home: HOME, weevbookGitDir: path.join(WEEVBOOK_DIR, '.git'), log: (l) => console.error(l) })
  keepOnConsent({
    dataDir: DATA_DIR, dir: WEEVBOOK_DIR, sessions, machine: MACHINE.id, home: HOME, claudeDir: CLAUDE_DIR, codexDir: CODEX_DIR, roots: PROJECT_ROOTS,
    conversations: () => [...w.store.byFile.values()].map((t) => ({ file: t.file, provider: t.tool, openedAt: t.openedAt, lastActivityAt: t.lastActivityAt })),
    kept: () => (WEEVBOOK_HUB ? 'hub' : vaultOn && vaultRemote() && fs.existsSync(VAULT_KEY_FILE) ? 'vault' : null),
    // A vault may be set up while weevilsd runs: looked for when a turn ends (two small files).
    ...(WEEVBOOK_HUB ? { checkpoint: takeCheckpoint } : vaultOn ? { checkpoint: async (turn: Parameters<typeof takeCheckpoint>[0]) => (vaultRemote() && fs.existsSync(VAULT_KEY_FILE) ? takeCheckpoint(turn) : null) } : {}),
    log: (l) => console.log(l),
  })
  if (vaultOn) {
    startVaultPusherWhenSet({ dir: WEEVBOOK_DIR, staging: VAULT_STAGING, remote: () => vaultRemote(), keyFile: VAULT_KEY_FILE, deployKey: VAULT_DEPLOY_KEY, machine: MACHINE.id, gh: which('gh') ?? 'gh', hub: !!WEEVBOOK_HUB, ...(ORCHESTRATOR ? { customDir: CUSTOM_DIR } : {}), log: (l) => console.error(l) })
  }
  let sync: HubSync | undefined
  if (WEEVBOOK_HUB) {
    sync = new HubSync({ dir: WEEVBOOK_DIR, dataDir: DATA_DIR, sessions, machine: MACHINE.id, hub: WEEVBOOK_HUB, steals: ORCHESTRATOR })
    sync.start()
    console.log(`[weevbook] hub sync on: ${WEEVBOOK_HUB.url}${ORCHESTRATOR ? ' (steals the leases of silent machines)' : ''}`)
  }
  // Moves are agreed (07-vault.md, step 4): `weevils weevbook move | agree` come here, and the machine that serves the
  // app, with a vault and no hub, watches the vault's leases: a machine gone silent makes weevboss ask, in one line.
  const vaultNow = () => (vaultOn ? vaultHere([]) : null)
  moves = startMoves({
    w, machine: MACHINE, dataDir: DATA_DIR, home: HOME, claudeDir: CLAUDE_DIR, codexDir: CODEX_DIR, roots: PROJECT_ROOTS, projectsDir: PROJECTS_DIR,
    ...(WEEVBOOK_HUB ? { hub: WEEVBOOK_HUB } : {}), ...(sync ? { sync } : {}), vault: vaultNow, watch: ORCHESTRATOR && vaultOn && !WEEVBOOK_HUB,
    poke: (thread) => threadsApp?.threads.poke(thread), announce: ORCHESTRATOR, title: (thread) => threadsApp?.topic?.(thread), log: (l) => console.log(l),
  })
  // Threads (step 4): every message goes to the dispatcher, which runs on the machine that serves the app.
  if (sync && THREADS) {
    // A turn the dispatcher gives this machine, for a thread the hub holds no line or checkpoint of: the vault's.
    const vault = () => {
      const v = vaultNow()
      return v ? vaultSource(v) : undefined
    }
    threadsApp = startThreads({ w, sync, machine: MACHINE.id, dispatcher: ORCHESTRATOR, dataDir: DATA_DIR, home: HOME, claudeDir: CLAUDE_DIR, codexDir: CODEX_DIR, roots: PROJECT_ROOTS, projectsDir: PROJECTS_DIR, preferred: preferredTool(), vault, ...(ORCHESTRATOR ? { moves: moves.moves } : {}), log: (l) => console.log(l) })
    w.threadRows = threadsApp.rows
    w.threadsRev = threadsApp.rev
    console.log(`[threads] on${ORCHESTRATOR ? ': this machine runs the dispatcher' : ''}`)
  }
}
startInfra()
startDiskUsage()
// Pont e-mail (deprecated: agent keys replace it) : sur la machine de l'orchestrateur, seulement avec WEEVILS_MAIL_BRIDGE=on
// et WEEVILS_MAIL_ADDRESS / _PASSWORD remplis.
let mailBridge = ORCHESTRATOR ? startMailBridge(w, DATA_DIR) : null
const restartMail = () => {
  mailBridge?.stop()
  mailBridge = ORCHESTRATOR ? startMailBridge(w, DATA_DIR) : null
  mailSeen = mailKeys()
}
// Le pont et les auteurs suivent le fichier de config à chaud : un mot de passe ou un auteur saisi (dans l'app, par
// « weevils config set » ou à la main) les met en route sans redémarrer weevils.
const MAIL_KEY = /^\s*(WEEVILS_(?:MAIL|AUTHOR)_[A-Z0-9_]*)\s*=\s*(.*?)\s*$/
const mailKeys = () => JSON.stringify(Object.entries(process.env).filter(([k]) => /^WEEVILS_(MAIL|AUTHOR)_/.test(k)).sort())
let mailSeen = mailKeys()
let mailFileKeys = new Set<string>()
const readMailKeys = () => {
  const fresh = new Map<string, string>()
  try {
    for (const line of fs.readFileSync(CONFIG_FILE, 'utf8').split('\n')) {
      const m = MAIL_KEY.exec(line)
      if (m) fresh.set(m[1], m[2].replace(/^["']|["']$/g, ''))
    }
  } catch {
    return
  }
  for (const k of mailFileKeys) if (!fresh.has(k)) delete process.env[k]
  for (const [k, v] of fresh) process.env[k] = v
  mailFileKeys = new Set(fresh.keys())
}
readMailKeys()
mailSeen = mailKeys()
fs.watchFile(CONFIG_FILE, { interval: 3000 }, () => {
  // Your factory: a key turned off stays out of the environment, even written again (server/your-factory.ts).
  applyKeys(keysOff(w.factory), CONFIG_FILE)
  readMailKeys()
  if (mailKeys() === mailSeen) return
  resetAuthors()
  console.log('[mail]', 'config changée : pont relu')
  restartMail()
})

// ---------------------------------------------------------------- secret partagé (ce soir) → passkey (demain)

fs.mkdirSync(CONFIG_DIR, { recursive: true })
fs.mkdirSync(DATA_DIR, { recursive: true })
const SECRET_FILE = path.join(CONFIG_DIR, 'secret')
if (!fs.existsSync(SECRET_FILE)) fs.writeFileSync(SECRET_FILE, crypto.randomBytes(18).toString('base64url'), { mode: 0o600 })
const SECRET = fs.readFileSync(SECRET_FILE, 'utf8').trim()
// The machine's local token: what weevils-cli, weevils-update and the main machine of a federation send
// (LOCAL_TOKEN_HEADER) to be trusted without the access code. A 0600 file in DATA_DIR, which an automation's jail
// does not see; server/install.sh may have written it first (same format, one header line).
const LOCAL_TOKEN_FILE = path.join(DATA_DIR, 'local-token')
try {
  fs.writeFileSync(LOCAL_TOKEN_FILE, `X-Weevils-Local: ${crypto.randomBytes(32).toString('hex')}\n`, { mode: 0o600, flag: 'wx' })
} catch {
  /* already there */
}
fs.chmodSync(LOCAL_TOKEN_FILE, 0o600)
const LOCAL_TOKEN = parseLocalToken(fs.readFileSync(LOCAL_TOKEN_FILE, 'utf8'))
if (!LOCAL_TOKEN) throw new Error(`${LOCAL_TOKEN_FILE}: unreadable local token, delete it and restart weevilsd`) // i18n-ignore: startup error in the service log
configureLocalAuth({ token: LOCAL_TOKEN, jailed: (socket) => jailedPeer(socket) })
// The core on every machine, one leader (docs/project/core-everywhere.md, WEEVILS_LEAD=1). Off: null, and weevilsd is
// what it always was.
let fleet = VAULT_FLEET ? new VaultFleet(fleetTicket) : undefined
const canLead = () => fs.existsSync(path.join(DIST_DIR, 'index.html')) && fs.existsSync(path.join(NEXT_DIST_DIR, 'index.html'))
const makeLead = () => new Lead({
  fleet, me: MACHINE.id, role: LEAD.role, term: LEAD.term, dataDir: DATA_DIR, configDir: CONFIG_DIR, hubAlias: LEAD.hubAlias, localToken: LOCAL_TOKEN, port: PORT,
  peers: () => membersFrom({ remotes: remotesIn(CONFIG_FILE), dataDir: DATA_DIR, hubAlias: LEAD.hubAlias, tokenFile: (id) => remoteTokenFile(id) }),
  canLead,
  prefer: (process.env.WEEVILS_LEAD_PREFER ?? '').split(',').map((x) => x.trim()).filter(Boolean),
})
let lead = LEAD.on ? makeLead() : null
if (lead) {
  console.log(`[lead] ${MACHINE.id}: ${LEAD.role}, term ${LEAD.term} (${LEAD.why})`)
  // The hub lets the other members reach its core through their tunnel (their SSH key's permitopen).
  if (!VAULT_FLEET && !LEAD.hubAlias) {
    try {
      widenJoinKeys(path.join(HOME, '.ssh', 'authorized_keys'), PORT)
    } catch (e) {
      console.error('[lead] keys', (e as Error).message)
    }
  }
  lead.start()
}
/** Saisie tolérante : majuscules, espaces et caractères qui se confondent (0/O, 1/l/I) ne font pas échouer. */
const foldCode = (c: string) => c.replace(/\s+/g, '').toLowerCase().replace(/o/g, '0').replace(/[il]/g, '1')
const sameCode = (a: string, b: string) => {
  const x = crypto.createHash('sha256').update(foldCode(a)).digest()
  const y = crypto.createHash('sha256').update(foldCode(b)).digest()
  return crypto.timingSafeEqual(x, y)
}
// Appareils connectés : un nouveau code d'accès les déconnecte tous (server/device-tokens.ts).
const TOKENS_FILE = path.join(DATA_DIR, 'tokens.json')
const tokens = loadTokens(TOKENS_FILE, SECRET)
const saveTokens = () => saveDeviceTokens(TOKENS_FILE, SECRET, tokens)
// Written again at once with this code's mark: a list from before, or the devices of an old code, gone.
try {
  saveTokens()
} catch (e) {
  console.error('[devices]', (e as Error).message)
}

// ---------------------------------------------------------------- accueil et branchements (server/setup.ts)

const hints = new Hints(DATA_DIR)
// Another computer from one line (server/join.ts): its one-time codes, and the key each one lets in.
// Re-evaluate on every invitation: onboarding can finish vault setup while
// this daemon is running. Explicit SSH, private and local routes stay private.
const relayJoin = () => ORCHESTRATOR && !LEAD.on && process.env.WEEVILS_LEAD !== '0' && process.env.WEEVILS_LEAD_VAULT !== '0' &&
  PUBLIC_URL.startsWith('https://') && address.portable()
const join = new Join({
  fleet: () => !!fleet || relayJoin(),
  file: path.join(DATA_DIR, 'join.json'), authorizedKeys: path.join(HOME, '.ssh', 'authorized_keys'), service: path.join(HOME, '.local', 'bin', 'weevils-service'),
  remotes: () => remotesIn(CONFIG_FILE), machineIds: () => w.snapshot().machines.map((m) => m.id), ...(LEAD.on ? { corePort: PORT } : {}),
})
// A machine plugged in from its line: in the list at once (installing), on the port its key may open, kept in
// WEEVILS_REMOTES so its own installer finds it there (no restart); and why, if its install stopped.
const SERVICE_BIN = path.join(HOME, '.local', 'bin', 'weevils-service')
function machineJoined(id: string, port: number) {
  const url = `http://127.0.0.1:${port}`
  const rest = remotesIn(CONFIG_FILE).split(',').map((x) => x.trim()).filter((x) => x && !x.startsWith(`${id}=`))
  writeConfig({ WEEVILS_REMOTES: [...rest, `${id}=${url}`].join(',') })
  w.addRemote(id, url).joined()
  setup.joined(id)
}
function machineJoinFailed(id: string, why: string, fix: string) {
  w.remotes.find((r) => r.id === id)?.failed(why, fix)
  setup.joinFailed(id, why, fix)
}
// Your factory's switch drives another machine's link: off, its tunnel is cut here and its next one waits (weevils-service
// hold, which reads remotes/<id>.off) until it is switched on, which lets it in within a second.
const offFlag = (id: string) => path.join(CONFIG_DIR, 'remotes', `${id.replace(/[^A-Za-z0-9_.-]/g, '_')}.off`)
function machinePower(id: string, on: boolean) {
  if (id === MACHINE.id || !w.remotes.some((r) => r.id === id)) return
  try {
    if (on) fs.rmSync(offFlag(id), { force: true })
    else {
      fs.mkdirSync(path.dirname(offFlag(id)), { recursive: true, mode: 0o700 })
      fs.writeFileSync(offFlag(id), '')
      execFile(SERVICE_BIN, ['drop', id], { timeout: 15_000 }, () => undefined)
    }
  } catch (e) {
    console.error('[machines] switch:', (e as Error).message)
  }
}
for (const r of w.remotes) machinePower(r.id, !w.factory.machinesOff.includes(r.id))
// Another machine's tunnel process whose connection is gone (weevils-service reap): ended at start, then every
// 10 minutes. Left alone, one more looped at each drop and 93 of them choked a main machine (8 Dec 2026).
function reapTunnels() {
  if (!fs.existsSync(SERVICE_BIN)) return
  execFile(SERVICE_BIN, ['reap'], { timeout: 30_000 }, (_e, out) => {
    const n = /^reaped (\d+)$/m.exec(String(out ?? ''))?.[1]
    if (n) console.log(`[machines] ended ${n} tunnel process(es) whose connection was gone`)
  })
}
reapTunnels()
setInterval(reapTunnels, 10 * 60_000).unref()
// The vault for a machine that joins (07-vault.md): its deploy key on the vault's repository, the remote and the key back.
const joinVault = (id: string, pub: string) => shareVault({ remote: vaultRemote(), keyFile: VAULT_KEY_FILE, id, pub, gh: ghRunner(which('gh') ?? 'gh', 20_000), notes: path.join(DATA_DIR, 'vault-machines.json') })
// weevboss creates projects there, and a job handed to a session (weevils do) runs there.
if (ORCHESTRATOR) fs.mkdirSync(PROJECTS_DIR, { recursive: true })
const setup = new Setup({
  bump: () => w.bump(),
  // The person's own projects: weevils' own install (its checkout, or the installation entry) is not one of theirs.
  feed: () => {
    const snap = w.snapshot()
    const mine = snap.projects.filter((p) => p.kind !== 'installation' && p.workstream?.kind !== 'self-improvement')
    return { machines: snap.machines, projects: mine.length, names: mine.map((p) => p.name) }
  },
  remoteFacts: async () => (await Promise.all(w.remotes.filter((r) => r.online).map((r) => r.call<MachineFacts>('GET', '/api/infra/facts').catch(() => null)))).filter((f): f is MachineFacts => !!f),
  // Claude's sign-in on another machine (server/machine-claude.ts): through its tunnel, with its local token.
  machineCall: <T,>(id: string, p: string, body: unknown, timeout: number) => {
    const r = w.remotes.find((x) => x.machineId() === id) ?? w.remotes.find((x) => x.id === id)
    if (!r) throw new Error(`no machine ${id}`) // i18n-ignore: internal, never shown as is
    return r.call<T>('POST', p, body, timeout)
  },
  devices: () => tokens.size,
  push: () => w.push.count,
  shortcut: () => !!shortcutToken(),
  seen: () => hints.get().seen,
  hasHistory: () => w.snapshot().main.some((m) => m.role === 'user'),
  startMail: restartMail,
  handoff: (text, brief) => w.sendMain(text, brief),
  memory: () => w.memory,
  // Turn mode: the memory sits in every turn's view; the thread only hears when it changed.
  bossId: () => (w.bossTurns ? 'turns' : w.bossConversation()),
  delegate: (text, brief) => w.create({ projectId: '', tool: preferredTool(), text: `${text}\n\n${brief}` }),
  connectorOn: () => connectorOn(),
  join: ORCHESTRATOR ? join : undefined,
  joinAddress: () => fleet ? Promise.resolve(PUBLIC_URL) : address.forJoin(),
  // « Ask me first », the onboarding's link: the same global choice as Your factory's.
  askFirst: ORCHESTRATOR ? () => !chooseAgents(true).refused : undefined,
})
w.setup = setup
// The onboarding lab (server/lab.ts): a builder's dev tool, off unless WEEVILS_LAB_DIR is set.
const lab = process.env.WEEVILS_LAB_DIR?.trim() ? new Lab(process.env.WEEVILS_LAB_DIR.trim(), DATA_DIR, () => setup.restep()) : null
if (lab) setInterval(() => void lab.tick(), 2000).unref()

// ---------------------------------------------------------------- mémoire, auto (machine principale)

const memory = new Memory()
memory.onChange(() => w.bump())
const optimizers = new Optimizers(w, memory)
// L'optimiseur de coûts (server/cost.ts) : une automatisation intégrée de la page auto, toutes les 30 min, sans modèle.
const cost = new CostOptimizer({
  snapshot: () => w.snapshot(),
  fileOf: (id) => w.store.get(id)?.file,
  bossId: () => w.bossConversation(),
  command: (id, cmd) => w.command(id, cmd),
  commandMain: (cmd) => w.commandMain(cmd),
  key: (id, key) => w.key(id, key),
  autoTasks: () => optimizers.list(),
  ledger: () => ledger.days(7),
  post: (item) => foryou?.add(item),
})
if (ORCHESTRATOR) {
  w.memory = memory
  w.optimizers = optimizers
  // weevils' own checkout (the recursive signature) when the server runs from one inside the project roots.
  const self = path.basename(path.resolve(import.meta.dirname, '..'))
  const selfRepo = (() => { try { return w.workstreamForRepo(self) ? self : null } catch { return null } })()
  optimizers.registerBuiltin('cost', (now) => cost.run(now), { title: tr(CostM).title, why: tr(CostM).seedWhy, every: COST_EVERY_MS, repo: selfRepo })
  optimizers.start()
}

// ---------------------------------------------------------------- « pour toi » (machine principale, server/foryou.ts)

/** Niveau et disque de chaque machine, pour les alertes du flux : demandés en arrière-plan, jamais sur le chemin d'une requête. */
const machineStates = async (): Promise<MachineState[]> => {
  const here = brief()
  const disk = await fs.promises.statfs(DATA_DIR).then((d) => (d.blocks ? Math.round((1 - d.bavail / d.blocks) * 100) : undefined)).catch(() => undefined)
  const far = await Promise.all(
    w.remotes.filter((r) => r.online).map(async (r): Promise<MachineState | null> => {
      const m = await r.call<{ machines: MachineBrief[] }>('GET', '/api/infra/brief?local=1').then((d) => d.machines[0]).catch(() => null)
      return m ? { id: r.snap?.machines[0]?.id ?? r.id, name: r.snap?.machines[0]?.name ?? r.id, level: m.level } : null
    }),
  )
  return [{ id: here.id, name: here.name, level: here.level, disk }, ...far.filter((m): m is MachineState => !!m)]
}
// La charge de cette machine telle que GET /api/tips la lit (tips-state.json, écrit chaque minute), relue de temps en temps.
let tipLoad: { at: number; loads: MachineLoad[] } = { at: 0, loads: [] }
// La voix de chacun dans le flux : weevboss garde celle de l'app, chaque auteur extérieur a la sienne (server/foryou-voice.ts).
const voices = new Voices({ bossVoice: () => w.voiceId ?? cartesia()?.voice })
// Talks (server/talks.ts, docs/talks.md): the conversations the team brings in For you, from real state only. Main
// machine only, like For you. Outcomes go into the project's documentation (server/talk-outcomes.ts).
// What the person reads in a talk (the team's answers, the tellings) is written by a strong, fast model and reaches
// the app while it is written (server/talk-model.ts); the structured reads stay on smart().
const talkModel = new TalkModel()
process.once('exit', () => talkModel.close())
const talks: Talks | null = ORCHESTRATOR
  ? new Talks({
      model: (prompt, schema) => smart(prompt, 90_000, schema),
      write: (prompt, o) => talkModel.ask(prompt, { ...(o.warm ? { warm: o.warm } : {}), ...(o.onWords ? { onWords: o.onWords } : {}), caller: `talk-${o.kind}` }),
      warm: (id) => void talkModel.warm(id),
      // The words being written travel as deltas on the open event stream (server/draft-stream.ts), never as a new
      // For you stream for each growth.
      drafted: (key, text) => liveEvents.draft(key, text),
      // For a talk told in depth: the commit a fact names, the own words of the requests it is about.
      material: ({ projectId, text, asks, deep }) => {
        const repo = projectId ? w.snapshot().projects.find((p) => p.id === projectId)?.repos[0] : undefined
        let repoDir: string | undefined
        try { repoDir = repo ? w.repoDir(repo) : undefined } catch { /* not on this machine */ }
        return talkMaterial({ text, ...(asks ? { asks } : {}), ...(repoDir ? { repoDir } : {}), ...(deep ? { deep } : {}), ask: (id) => { const a = w.ledger?.ask(id); return a ? { text: a.text, quote: a.quote, at: a.at, status: a.status } : undefined } })
      },
      writer: outcomeWriter({ ledger: () => w.ledger, docs: async () => projectDocs(w, () => lang()) }),
      docs: (projectId) => {
        const repo = w.snapshot().projects.find((p) => p.id === projectId)?.repos[0]
        try { return repo ? docsExcerpt(w.repoDir(repo)) : '' } catch { return '' }
      },
      // The only settings a talk may change (talks-scout.ts AGREE_SETTINGS).
      applySetting: (key, value) => {
        if (key === 'relay.mode') {
          relay.set({ mode: value })
          return true
        }
        if (key === 'placement') {
          // Read at each placement (machine-pick.ts placementOf): written to the config and live at once.
          writeConfig({ WEEVILS_PLACEMENT: value })
          process.env.WEEVILS_PLACEMENT = value
          return true
        }
        return false
      },
      projectName: (id) => w.snapshot().projects.find((p) => p.id === id)?.name,
      // What the talks' model knows (server/talks-context.ts): small, from live state, cached per talk.
      context: ({ projectId, topic, heard }) => {
        const snap = w.snapshot()
        const repo = projectId ? snap.projects.find((p) => p.id === projectId)?.repos[0] : undefined
        let docs = ''
        try { docs = repo ? docsDigest(w.repoDir(repo)) : '' } catch { /* no docs */ }
        const ledger = w.ledger
        const j = w.bossTurns?.journal
        if (j) j.sync()
        const recent = (j?.entries() ?? []).filter((e) => e.role === 'user' || e.role === 'assistant').slice(-4).map((e) => ({ role: e.role === 'assistant' ? 'weevboss' : 'person', text: e.text, at: e.at }))
        const sessions = snap.sessions.filter((x) => (projectId ? x.projectId === projectId : true) && !x.id.startsWith('__')).map((x) => ({ id: x.id, name: x.title || x.id.slice(0, 8), state: String(x.status), lastAt: x.lastActivityAt, ...(x.now ? { last: x.now } : {}), ...(x.workStartedAt ? { since: x.workStartedAt } : {}) }))
        const goals = (ledger?.goals() ?? []).filter((g) => g.status === 'active').map((g) => { const st = ledger!.goalStats(g.id); return { id: g.id, title: g.title, open: st.open, total: st.total, ...(g.why ? { why: g.why } : {}) } })
        return talkDigest({ topic, ...(heard ? { heard } : {}), now: Date.now(), docs, goals, ...(ledger ? { search: (q: string) => { const h = ledger.search(q, 200); return { knowledge: h.knowledge.map((k) => ({ kind: k.kind, text: k.text })), asks: h.asks.map((a) => ({ id: a.id, status: a.status, text: a.text, progressAt: a.progressAt, from: a.from, at: a.at, quote: a.quote, ...(a.goal ? { goal: a.goal } : {}) })), log: h.log } } } : {}), recent, sessions })
      },
      // A fast exit: the action (or the talk) goes to weevboss as the person's message, into the request ledger.
      act: (said, brief) => w.sendMain(said, brief, 'device'),
      onChange: () => foryou?.liveChanged(),
      facts: (): Promise<Facts> => gatherFacts({
        snapshot: () => w.snapshot(),
        eligible: (s): boolean => foryou?.eligible(s) ?? false,
        ledger: () => w.ledger,
        repoDir: (repo) => w.repoDir(repo),
        mails: () => (foryou?.recent(['mail'], 60) ?? []).map((i) => ({ who: i.who, subject: i.title ?? '', at: i.at })),
        spend: () => spendEntries(),
        machines: async () => (await factoryView(factoryDeps())).machines.map((m) => ({ id: m.id, name: m.name, kind: m.kind, load: m.load, online: m.online })),
        talks: talks!,
      }),
    })
  : null
/** Projects and the last activity of their real conversations (the talks' calm rules). */
const talkProjects = () => {
  const snap = w.snapshot()
  return snap.projects.map((p) => ({ id: p.id, lastActivityAt: Math.max(0, ...snap.sessions.filter((s) => s.projectId === p.id && (foryou?.eligible(s) ?? false)).map((s) => s.lastActivityAt)) }))
}
const captureLibrary = new Captures(DATA_DIR)
const mediaShelf = new MediaShelf({ file: path.join(DATA_DIR, 'foryou-media.json'), roots: [...PROJECT_ROOTS, INBOX_DIR, DATA_DIR] })
// The covers weevils once drew for posts that came with no picture: their folder goes (a post shows a picture only
// when it has a real one: what an agent published, a capture, a compare).
fs.rm(path.join(DATA_DIR, 'foryou-covers'), { recursive: true, force: true }, () => {})
const foryou: ForYou | null = ORCHESTRATOR
  ? new ForYou(w, {
      softwares: () => softwareCatalog(w),
      numbers: new ForYouNumbers({ ledgerFile: path.join(DATA_DIR, 'boss', 'ledger.json'), roots: PROJECT_ROOTS, fr: () => installationLang() === 'fr' }),
      shelf: mediaShelf,
      isTestBrief,
      optimizers: () => ({ accept: (id) => optimizers.accept(id) === true, refuse: (id) => optimizers.refuse(id) }),
      tips: (snap, now) => {
        if (now - tipLoad.at > 5 * 60_000) tipLoad = { at: now, loads: [new LoadSampler().local()] }
        return { snap, now, loads: tipLoad.loads, dictation: !!openaiKey(), reapMs: KILL_AFTER_MS }
      },
      quotas,
      machines: machineStates,
      mail: () => mailBridge,
      voiceOf: (who) => voices.of(who),
      liveThemes: liveThemesReader([DIST_DIR, NEXT_DIST_DIR]),
      addedThemes: addedThemesIn,
      // The cost optimiser's taps, and the own-changes notice's « update and keep / drop them » (server/updates.ts).
      op: async (op) => { if (isUpdateOp(op)) { updateOp(op); w.bump() } else await cost.op(op) },
      // Each session result card's title, from its whole closing message (subscription haiku, ~2 s).
      title: (prompt) => (claudeAvailable() ? haiku(prompt, 45_000) : Promise.resolve('')),
      // Each result card's words in plain language (server/foryou-words.ts), once per result.
      words: (prompt) => (claudeAvailable() ? haiku(prompt, 45_000) : Promise.resolve('')),
      // The user's own words: context for the stream, never handed back as weevils' idea.
      said: () => memory.list().map((m) => m.text),
      // The talks lead the stream; a round of the scout runs while the app looks at For you (at most every 30 min).
      talks: (): ForYouItem[] => {
        if (talks && foryou?.wanted()) void talks.scout().catch((e: unknown) => console.error('[talks] scout', (e as Error).message))
        return talks?.items() ?? []
      },
      talkAside: (id) => void talks?.aside(id),
    })
  : null
w.foryou = foryou
// ---------------------------------------------------------------- mode sommeil (server/sleep.ts, machine principale)
const sleep = new Sleep(path.join(DATA_DIR, 'sleep.json'))
// The theme, one for every device and address (server/theme-pref.ts).
w.theme = new ThemePref(path.join(DATA_DIR, 'theme.json'))
// The person's own layer changed (an agent wrote a theme of theirs): every device reloads it with the next snapshot.
{
  let rev = customLayer.config()?.rev ?? ''
  setInterval(() => {
    const now = customLayer.config()?.rev ?? ''
    if (now !== rev) { rev = now; w.bump() }
  }, 5000).unref()
}
if (ORCHESTRATOR) {
  w.sleep = sleep
  optimizers.sleep = sleep
  // Asleep: only real blockers reach the phone.
  w.push.asleep = () => sleep.on
  sleep.onChange((on, night, now) => {
    // Stops the runs that end on wake before the recap reads them.
    optimizers.sleepChanged(on, now)
    if (!on && night) foryou?.addRecap(night, optimizers.recapAutos())
    w.bump()
  })
}
// Ce qui est écrit ou compté dans le flux (point de weevboss, idées, « tu savais que », jalons, barres du jour) : une
// seule boucle, sur son propre minuteur, jamais sur le chemin d'une requête (server/foryou-curator.ts).
if (foryou) {
  const curator = new Curator(foryou, {
    deployment: () => {
      try { return JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '../dist/build.json'), 'utf8')) } catch { return null }
    },
    memory: () => w.memory,
    repoDir: (repo) => w.repoDir(repo),
    advice: async () => (await infraDetail()).advice,
  })
  foryou.curator = curator
  curator.start()
  // Recent result cards stored before titles existed (or whose title failed): titled once, in the background.
  setTimeout(() => foryou.titleRecentResults(), 15_000).unref?.()
  // Recent results read once into plain words (server/foryou-words.ts), a little after the titles.
  setTimeout(() => foryou.wordRecent(Date.now(), true), 40_000).unref?.()
  // Cards that wait on the person checked against the real state (server/foryou-settle.ts): settled once done or lapsed.
  setInterval(() => void foryou.checkWaits(), 60_000).unref?.()
  // And a card left untitled later (a title call that failed, a rewrite at the wrong moment) heals without a restart.
  setInterval(() => foryou.titleRecentResults(2), 10 * 60_000).unref?.()
  // A result whose work is not live yet says what is left, and turns plain once it is (server/foryou-live.ts).
  setInterval(() => void foryou.checkShipped(), 60_000).unref?.()
  // « What's new » (server/whats-new.ts): at most one card a week, while the app looks, never one per update.
  const news = whatsNew({ changelog: path.join(import.meta.dirname, '..', 'docs', 'changelog.md'), file: path.join(DATA_DIR, 'whats-new.json') })
  setInterval(() => {
    try {
      if (!foryou.wanted()) return
      const card = news(Date.now())
      if (card && foryou.add(card)) w.bump()
    } catch (e) {
      console.error('[whats-new]', (e as Error).message)
    }
  }, 5 * 60_000).unref?.()
  // weevboss asks when a new version meets the person's own changes, or waits for « Update now »: one card per question,
  // retired once it is answered, here, in Settings, or by itself (docs/updates.md « When an update meets your own changes »).
  setInterval(() => {
    try {
      const q = questionNotice()
      if (q.retire && foryou.has(q.retire)) foryou.dismiss(q.retire)
      if (q.card && foryou.add(q.card)) w.bump()
      else if (q.retire) w.bump()
    } catch (e) {
      console.error('[updates]', (e as Error).message)
    }
  }, 2 * 60_000).unref?.()
  // An install that stopped getting new versions says so once, calmly, with the fix one tap away (docs/updates.md).
  setInterval(() => {
    try {
      const card = stuckNotice()
      if (card && foryou.add(card)) w.bump()
    } catch (e) {
      console.error('[updates]', (e as Error).message)
    }
  }, 15 * 60_000).unref?.()
}
// ---------------------------------------------------------------- relais Codex pendant la limite de Claude (chaque machine, pour ses sessions)

let codexSeen = { at: 0, ok: false }
const codexReady = () => {
  // Turned off in Your factory: never handed work (server/your-factory.ts). Not connected by the person: never used.
  if (!engineOn('codex')) return false
  if (Date.now() - codexSeen.at > 30_000) codexSeen = { at: Date.now(), ok: !!which('codex') && codexLogged() }
  return codexSeen.ok
}
// Several Claude accounts of the user's own (off unless WEEVILS_CLAUDE_ACCOUNTS=1): tried before the Codex relay.
const claudeAccounts = new ClaudeAccounts({
  root: defaultRoot(HOME), claudeHome: path.join(HOME, '.claude'), claudeJson: path.join(HOME, '.claude.json'),
  mainQuota: claudeQuota, windows: claudeWindows, bin: () => which('claude') ?? 'claude', env: () => shellEnv(),
})
setAccounts(claudeAccounts)
const health = new ProviderHealth(path.join(DATA_DIR, 'provider-health.json'), async () => ({ ...(await quotas()), claude: await claudeAccounts.quota() }), tool => {
  // An engine the person did not connect (server/ai-consent.ts), or turned off in Your factory, is never a way out,
  // whatever sign-in the machine has.
  if (!engineOn(tool)) return false
  const s = providerStatus(tool)
  return s.installed && s.logged
})
const relay = new Relay(w.relayHost(), { ...defaultDeps(() => claudeAccounts.quota(), codexReady), health, ...(accountsOn() ? { accounts: claudeAccounts } : {}) })
// With threads (WEEVILS_THREADS), the dispatcher moves a thread between accounts and providers: no relay runs.
/** Money spent beyond the plans since a time: fast mode in this machine's transcripts, and what the GPU pods of the
 *  providers with a key cost per hour (read at most every 10 minutes). */
let podRate = { at: 0, perHour: 0 }
const paidSince = async (since: number, now: number): Promise<number> => {
  let usd = 0
  for (const e of spendEntries()) if (e.fast && e.at > since && e.at <= now) usd += e.cost
  if (now - podRate.at > 10 * 60_000) {
    let perHour = 0
    for (const [id, key] of [['runpod', 'RUNPOD_API_KEY'], ['vast', 'VAST_API_KEY']] as const) {
      const k = process.env[key]
      if (k) perHour += (await readMeter(id, k).catch(() => null))?.perHour ?? 0
    }
    podRate = { at: now, perHour }
  }
  return usd + (podRate.perHour * Math.max(0, now - since)) / 3600_000
}
const starts = new SessionStarts(w, path.join(DATA_DIR, 'session-starts'))
// The monthly money cap (server/money-cap.ts): the main machine counts what is spent beyond the plans.
const moneyCap = ORCHESTRATOR ? new MoneyCap(DATA_DIR, paidSince) : null
if (moneyCap) {
  w.moneyLeft = () => moneyCap.left()
  setMoneyLeft(() => moneyCap.left())
  const tick = () => void moneyCap.tick().catch((e) => console.error(`[money] ${(e as Error).message}`))
  setTimeout(tick, 20_000).unref()
  setInterval(tick, 2 * 60_000).unref()
}
if (!THREADS) {
  w.relay = relay
  setProviderRoute(tool => relay.executionTool(tool))
  relay.start()
}else if(ORCHESTRATOR&&BOSS_TURNS){
  const providers=new BossProviderRouting({health,machine:MACHINE.id,binding:tool=>w.captureBossBinding(tool),
    eligible:tool=>{if(!aiAllowed(tool)||switchedOff(tool))return false;const status=providerStatus(tool);if(!status.installed)return false;if(tool==='claude'){const binding=claudeAccounts.bindingSnapshot();return binding.slotId!==MAIN||binding.configDir!==null?claudeAccounts.logged(binding.slotId):status.logged}return status.logged},
    read:async binding=>{
      if(binding.tool==='claude'){
        if(!binding.ownerSlot||!binding.ownerRevision)return null
        return claudeAccounts.quotaOf(binding.ownerSlot,{slotId:binding.ownerSlot,configDir:binding.env.CLAUDE_CONFIG_DIR??null,accountKey:binding.accountKey,revision:binding.ownerRevision})
      }
      if(!binding.env.CODEX_HOME||!binding.ownerRevision)return null
      return codexQuotaFor({home:binding.env.CODEX_HOME,accountKey:binding.accountKey,revision:binding.ownerRevision})
    },policy:()=>readQuotaContinuity(),owns:request=>w.ownsBossRoute(request),observationOwned:observation=>w.ownsBossObservation(observation),permits:(request,tool)=>w.permitsBossRoute(request,tool),model:tool=>w.bossModelForRouting(tool)
  })
  w.setBossProviderRouting(providers)
  const observe=()=>void providers.refresh().catch(()=>console.error('[weevboss] quota observation pending')) // i18n-ignore: structural server log
  observe();setInterval(observe,60_000).unref()
}

const asDevice = (d: any): Device => ({
  os: ['ios', 'android', 'mac', 'windows', 'linux'].includes(d?.os) ? d.os : 'other',
  mobile: !!d?.mobile,
  standalone: !!d?.standalone,
})
/** Le lien de connexion (avec le code), pour le QR de l'accueil : l'adresse publique, sinon celle par laquelle l'app est ouverte. */
const loginLink = (req: http.IncomingMessage) => {
  const host = String(req.headers['x-forwarded-host'] ?? req.headers.host ?? `127.0.0.1:${PORT}`)
  const proto = String(req.headers['x-forwarded-proto'] ?? 'http')
  return `${(PUBLIC_URL || `${proto}://${host}`).replace(/\/$/, '')}/#k=${SECRET}`
}

/** weevils' public address from now on: every link it makes, the config, and the login link the install keeps. */
const adoptPublicUrl = (url: string) => {
  setPublicUrl(url)
  try { writeConfig({ WEEVILS_PUBLIC_URL: url }) } catch (e) { console.error('[link] config:', (e as Error).message) }
  // The login link the install keeps for the person (install.sh: login-link, mode 600) follows too.
  const kept = path.join(DATA_DIR, 'login-link')
  try { if (url && fs.existsSync(kept)) fs.writeFileSync(kept, `${url}/#k=${SECRET}\n`, { mode: 0o600 }) } catch { /* kept as it was */ }
}
/** The phone learns the new address (push does not go through the old one, so it arrives even when that one is dead). */
const announceAddress = async (url: string, permanent = false) => {
  await waitServed(url)
  for (let i = 0; i < 20 && !w.push.enabled; i++) await new Promise((r) => setTimeout(r, 500))
  const t = tr(P)
  await w.push.send({ title: permanent ? t.stableTitle : t.linkTitle, body: (permanent ? t.stableBody : t.linkBody)(new URL(url).host), url: `${url}/#k=${SECRET}`, tag: 'link', category: 'warning' })
}

// A computer's quick tunnel comes back under a new address after each restart: weevils takes it for every link it
// makes and sends the phone the new login link (server/tunnel-link.ts). Only until it has a stable address (below).
if (!LEAD.on || ORCHESTRATOR) new TunnelFollower({
  file: path.join(DATA_DIR, 'link.log'),
  current: () => PUBLIC_URL,
  adopt: adoptPublicUrl,
  announce: (url) => announceAddress(url),
}).start()

// The stable address (server/stable-address.ts): https://<handle>.tryweevils.scarville.tech, through the relay, the
// same after every restart. A computer still on a quick tunnel moves to one by itself, once, and its old tunnel stops.
const address = new StableAddress({
  env: () => process.env,
  port: PORT,
  publicUrl: () => PUBLIC_URL,
  write: writeConfig,
  adopt: adoptPublicUrl,
  announce: (url) => announceAddress(url, true),
  served: (url) => waitServed(url),
  retireTunnel,
  log: (l) => console.log(`[address] ${l}`),
  changed: () => w.bump(),
  // The version report its relay's operator sees (server/relay-installs.ts); WEEVILS_LINK_REPORT=0 keeps it here.
  report: () => installReport(),
})
const activate = firstMember(MACHINE.id, writeConfig, ticket => {
  // Already the sole orchestrator. Install the same guard, renewals and write
  // barrier as on a normal promotion without interrupting the phone or jobs.
  Object.assign(LEAD, { on: true, role: 'leader', term: ticket.term, why: 'vault' })
  fleet = new VaultFleet(ticket)
  lead = makeLead()
  lead.start()
  return fleet
}, () => relayJoin() && canLead() && !!vaultRemote() && fs.existsSync(VAULT_KEY_FILE) && address.status().state === 'online')
if (!LEAD.on || ORCHESTRATOR) void address.start().catch((e) => console.error('[address]', (e as Error).message))
// The person's own files (server/own-files.ts): on anyone's install but the author's, their weevils' code too.
const ownDirs = (): OwnDirs => (isAuthor() ? {} : { code: path.resolve(import.meta.dirname, '..') })
// Settings → Version, with where bringing back a set-aside change stands (server/reapply.ts).
const reapplyWorking = (id: string) => w.snapshot().sessions.some((x) => x.id === id && !x.archived && (x.status === 'working' || x.status === 'needs_user'))
const versionInfo = () => updateInfo({ reapply: (st) => reapplyOf(st, readReapplyMemo(reapplyMemoFile(DATA_DIR)), reapplyWorking) })
/** The person's changes an update set aside, brought back by their own agent in a worktree of this checkout. */
const reapplyDeps = (): ReapplyDeps => {
  const cur = updateInfo().current
  return {
    dir: path.resolve(import.meta.dirname, '..'),
    dataDir: DATA_DIR,
    state: updateState(),
    version: cur ? versionLabel(cur.version) ?? cur.sha.slice(0, 7) : '',
    updater: updaterPath(),
    start: (cwd, title, text) => w.create({ projectId: MISC, tool: preferredTool(), text, title, cwd }),
  }
}
// The person's GitHub picture for their own column, when they have no photo of their own (server/own-column.ts).
setTimeout(() => void refreshGithubAvatar().catch(() => undefined), 30_000).unref?.()
setInterval(() => void refreshGithubAvatar().catch(() => undefined), 86_400_000).unref?.()
let notesKept: { at: number; notes: ReleaseNotes } | null = null
const notesNow = () => {
  if (!notesKept || Date.now() - notesKept.at > 60_000) notesKept = { at: Date.now(), notes: releaseNotes(path.resolve(import.meta.dirname, '..')) }
  return notesKept.notes
}
// The updater watched: a timer or launchd agent that stopped running never leaves this install behind in silence. And
// changes an update set aside get one try from the person's own agent, once the new version has settled.
setInterval(() => {
  try {
    watchUpdater()
  } catch (e) {
    console.error('[updates]', (e as Error).message)
  }
  void autoReapply({ ...reapplyDeps(), upSince: UPDATES_SINCE }).then((ok) => ok && w.bump()).catch((e) => console.error('[updates]', (e as Error).message))
}, 10 * 60_000).unref?.()

const logins = loginLimiter()
/** `weevils capture`: a few minutes of sign-in for a headless browser on this machine (server/capture-tokens.ts). */
const captures = new CaptureTokens()
const cookieToken = (req: http.IncomingMessage) => /(?:^|;\s*)wv=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1]
/** The cookie names a browser signed in with the access code (or claimed by a real browser on this machine). */
const hasDevice = (req: http.IncomingMessage) => {
  const t = cookieToken(req)
  return !!t && (tokens.has(t) || captures.valid(t))
}
/** A browser signed in with the access code, not a capture's short-lived sign-in: only it speaks as the user. */
const hasRealDevice = (req: http.IncomingMessage) => {
  const t = cookieToken(req)
  return !!t && tokens.has(t)
}
const authed = (req: http.IncomingMessage) => isLocal(req) || hasDevice(req)
/** Secrets in conversations reach a browser masked, each copied on demand (server/secret-redact.ts). */
const secrets = new SecretVault()
filterJson((res, body) => (res.req && redactsFor(res.req.method, res.req.url, !!cookieToken(res.req)) ? secrets.redact(body) : body))
/** A new device token, as the cookie of this browser. */
const issueDevice = (req: http.IncomingMessage, res: http.ServerResponse) => {
  const t = crypto.randomBytes(24).toString('base64url')
  tokens.add(t)
  saveTokens()
  // Secure seulement derrière HTTPS (Caddy envoie x-forwarded-proto) : sinon le navigateur jetterait le cookie en http simple.
  const secure = req.headers['x-forwarded-proto'] === 'https' ? ' Secure;' : ''
  res.setHeader('set-cookie', `wv=${t}; Path=/; HttpOnly;${secure} SameSite=Lax; Max-Age=31536000`)
}

// The connector (docs/spec/05-connector.md, step 5): off unless WEEVILS_CONNECTOR=1. ChatGPT or Claude.ai reaches /mcp
// with a token the person gave it on the consent page (the access code, or this browser signed in). The token opens
// /mcp only: the connector's tools, never /api. Changing the access code drops every connector token.
// weevboss turns it on when the person asks to plug in a chat app (server/setup.ts, brick "connector"): at once, and
// WEEVILS_CONNECTOR=1 in the config keeps it on at the next start.
// Where weevboss runs, what a chat app sends reaches weevboss's thread and the sessions (server/connector/agents.ts),
// signed by weevils with the agent's name, like an agent key's messages: weevboss takes them as a colleague's.
let connectorAuth: ConnectorAuth | null = null
let connector: ReturnType<typeof connectorHttp> | null = null
let connectorTools: Connector | null = null
const connectorRepos = reposUnder(PROJECT_ROOTS)
const connectorHost = (): ConnectorHost => ({
  // 'setup': weevboss is not signed in; the message waits for it (never reported to the chat app as delivered).
  toBoss: async (signed) => ((await w.sendMain(signed, undefined, 'server')).id === 'setup' ? 'setup' : undefined),
  bossReply: (since, ms) => w.waitMainReply(since, ms),
  bossBusy: () => !!w.snapshot().mainWorking,
  // The app's projects, then the repositories under the project roots no session has opened yet (Weevils.create
  // takes a repository's folder name as its project).
  projects: () => {
    const known = w.snapshot().projects.filter((p) => p.kind !== 'installation')
    const taken = new Set(known.flatMap((p) => [p.id, ...p.repos]))
    return [...known.map((p) => ({ id: p.id, name: p.name })), ...connectorRepos().filter((r) => !taken.has(r)).map((r) => ({ id: r, name: r }))]
  },
  sessions: () => w.snapshot().sessions.map((x) => ({ ...x, boss: w.isBossTarget(x.id) })),
  start: (o) => w.create({ projectId: o.projectId, tool: o.tool ?? preferredTool(), text: o.text, from: o.from }),
  send: async (id, text, from) => void (await w.send(id, text, from)),
  lastReply: async (id) => (await w.detailAny(id))?.messages.findLast((m) => m.role === 'assistant')?.text ?? null,
  notice: (text) => void setup.note(text),
})
// Every call and failure of the connector, on disk: weevilsd's console goes nowhere under its service.
const connectorLog = fileLog(path.join(DATA_DIR, 'connector.log'))
function connectorOn() {
  if (connector) return
  connectorAuth = new ConnectorAuth({ file: path.join(DATA_DIR, 'connector.json'), fingerprint: codeFingerprint(SECRET) })
  connectorTools = new Connector({
    dir: WEEVBOOK_DIR, machine: MACHINE.id, projects: connectorRepos,
    ...(threadsApp ? { accept: (thread, m) => threadsApp!.threads.accept(thread, { ...m, source: 'connector' }).then(() => undefined) } : {}),
    ...(ORCHESTRATOR ? { host: connectorHost() } : {}),
    agentsFile: path.join(DATA_DIR, 'connector-agents.json'), actionsFile: path.join(DATA_DIR, 'connector-actions.json'), onAuthors: resetAuthors,
    // What weevboss or a session cannot take this second lands from here by itself; which thread holds each saved
    // conversation, so that no send scans the weevbook.
    outboxDir: path.join(DATA_DIR, 'connector-outbox'), convsFile: path.join(DATA_DIR, 'connector-convs.json'),
    log: connectorLog,
    replyMs: (Number(process.env.WEEVILS_MAIL_REPLY_MIN) || 45) * 60_000,
    // A chat sent whole by a chat app that kept the 20 Nov list: its brief, written on the person's own AI.
    writeBrief: (prompt, schema, ms) => smart(prompt, ms, schema),
  })
  connectorTools.warm()
  connector = connectorHttp({
    auth: connectorAuth, publicUrl: () => PUBLIC_URL, hasDevice, limiter: logins, checkCode: (code) => sameCode(code, SECRET),
    tools: connectorTools, log: connectorLog,
    trace: connectorTrace(path.join(DATA_DIR, 'connector-trace.jsonl')),
    // Direct messages: only for the grants the owner names (WEEVILS_CONNECTOR_DIRECT_GRANTS), where weevboss runs; no
    // grant gains them by itself. Signed by weevils from the grant's app, never from the words.
    ...(ORCHESTRATOR ? { direct: new DirectConnector({
      dir: path.join(DATA_DIR, 'connector-direct'),
      allowed: (id) => (process.env.WEEVILS_CONNECTOR_DIRECT_GRANTS ?? '').split(',').map((x) => x.trim()).includes(id) && !!connectorAuth?.list().some((g) => g.id === id),
      sessions: () => w.snapshot().sessions.filter((x) => !x.archived && !x.offline && x.controllable && !w.isBossTarget(x.id)),
      deliver: async (target, text, app) => {
        const signed = signAs(app, text)
        if (target === '__main') await w.sendMain(signed, undefined, 'server')
        else await w.send(target, signed, app)
        return { id: target }
      },
    }) } : {}),
  })
  resetAuthors()
  console.log('[connector] on: /mcp')
}
if (CONNECTOR) connectorOn()

// Agent keys (docs/agents.md): a bot or a web agent writes to weevboss at /agent/v1 with its own key, made in the app's
// settings; its author (the key's name) is known to the app like a WEEVILS_AUTHOR_* line.
const agentKeys = new AgentKeyStore({ file: path.join(DATA_DIR, AGENT_KEY_FILE) })
setExtraAuthors(() => [...agentKeys.authors(), ...(connectorTools?.authors() ?? [])])
const agentApi = agentHttp({
  store: agentKeys, enabled: () => ORCHESTRATOR,
  send: (text) => w.sendMain(text, undefined, 'server'),
  waitReply: (since, ms) => w.waitMainReply(since, ms),
  replyTimeoutMs: (Number(process.env.WEEVILS_MAIL_REPLY_MIN) || 45) * 60_000,
})

// Who may speak as the user into weevboss's thread: a signed-in browser, never a script on this machine (server/boss-door.ts).
const door = bossDoor({ hasDevice: hasRealDevice, isBossTarget: (id) => w.isBossTarget(id), sourceAuthor, refusal: () => tr(M).bossUserOnly })
/**
 * Who a message to a session comes from (RequestOrigin, core.ts send): the person in the app (originOf), or weevboss
 * relaying the person (`weevils send --for-user`): weevboss's own pane (its runtime thread or its token, never a jailed
 * caller), during a turn the person started from the app or by voice (boss/origins.jsonl). Never read from the words.
 */
function requestOrigin(req: http.IncomingMessage, body: { origin?: unknown; forUser?: unknown }, from: string | undefined): RequestOrigin | undefined {
  const own = originOf(req, body)
  if (own || from !== 'weevboss' || body.forUser !== true) return own
  return isLocal(req) && !jailedPeer(req.socket) && w.bossServingUser() ? 'user' : undefined
}

// ---------------------------------------------------------------- utilitaires

// A successful JSON mutation is acknowledged only after the vault accepted its checkpoint.
// Keep the original route result (and any device cookie) private on a failed commit.
const json: typeof sendJson = (res, status, body) => {
  if (!fleet || !ORCHESTRATOR || status >= 300 || ['GET', 'HEAD', 'OPTIONS'].includes(res.req?.method ?? 'GET')) return sendJson(res, status, body)
  void fleet.checkpoint().then(() => sendJson(res, status, body), () => {
    res.removeHeader('set-cookie')
    sendJson(res, 503, { error: 'checkpoint_pending' })
  })
}

const readBody = (req: http.IncomingMessage, limit = 1 << 20) =>
  new Promise<any>((resolve, reject) => {
    let data = ''
    req.on('data', (c) => {
      data += c
      if (data.length > limit) {
        reject(new Error(tr(M).bodyTooLarge))
        req.destroy()
      }
    })
    req.on('end', () => {
      try {
        resolve(data ? JSON.parse(data) : {})
      } catch {
        reject(new Error(tr(M).badJson))
      }
    })
    req.on('error', reject)
  })

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.mp3': 'audio/mpeg',
  '.wasm': 'application/wasm',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
}

function serveStatic(req: http.IncomingMessage, res: http.ServerResponse, url: URL) {
  const pathname = url.pathname
  const choice = uiChoice({ cookie: req.headers.cookie, query: url.searchParams.get('ui'), nextBuilt: fs.existsSync(path.join(NEXT_DIST_DIR, 'index.html')), fallback: process.env.WEEVILS_UI })
  // « ?ui=… »: kept for this browser, then the same address without it.
  if (choice.set) {
    url.searchParams.delete('ui')
    res.writeHead(302, { location: `${url.pathname}${url.search}`, 'set-cookie': `${UI_COOKIE}=${choice.set}; Path=/; Max-Age=31536000; SameSite=Lax`, 'cache-control': 'no-store' })
    return void res.end()
  }
  const dirs = uiDirs(choice.ui, { classic: DIST_DIR, next: NEXT_DIST_DIR }, pathname)
  const index = path.join(dirs[0], 'index.html')
  let file = index
  if (pathname !== '/') {
    for (const dir of dirs) {
      const f = path.join(dir, pathname)
      if (f.startsWith(dir + path.sep) && fs.existsSync(f) && !fs.statSync(f).isDirectory()) { file = f; break }
    }
  }
  if (!fs.existsSync(file)) return json(res, 503, { error: tr(M).notBuilt })
  const ext = path.extname(file)
  res.writeHead(200, {
    'content-type': MIME[ext] ?? 'application/octet-stream',
    'cache-control': pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    // The app is never shown inside another page (clickjacking), and its addresses go nowhere as a Referer.
    'x-frame-options': 'DENY',
    'content-security-policy': "frame-ancestors 'none'",
    'referrer-policy': 'no-referrer',
    // The page depends on the interface this browser chose.
    ...(file === index ? { vary: 'Cookie' } : {}),
  })
  // The app's page carries this installation's language, for the devices that have picked none.
  if (file === index) return void res.end(withInstallLang(fs.readFileSync(file, 'utf8')))
  fs.createReadStream(file).pipe(res)
}

// ---------------------------------------------------------------- pages statiques des repos (navigateur intégré)

// Une petite appli faite par un agent (index.html, chemins relatifs) s'ouvre dans l'app sans domaine de preview :
// /api/site/<clé>/<repo>/… sert les fichiers du repo (dist/ s'il n'y a pas d'index.html à la racine). La clé (dérivée du
// code d'accès, donnée dans le snapshot) remplace le cookie, que le document isolé ne porte pas ; elle change toutes les
// heures (server/site.ts). La page est servie en bac à sable (CSP sandbox, sans allow-same-origin) : son JavaScript n'a
// pas l'origine de weevils et ne peut pas piloter l'API, même si le repo vient d'ailleurs. Seulement les fichiers du
// repo lui-même, liens symboliques résolus : jamais un fichier caché (.git, .env…) ni rien hors du repo.
const refreshSiteKey = () => {
  const k = siteKey(SECRET)
  if (k === w.siteKey) return
  const first = !w.siteKey
  w.siteKey = k
  if (!first) w.bump()
}
refreshSiteKey()
setInterval(refreshSiteKey, 60_000).unref()
const SITE_RE = /^\/api\/site\/([\w-]{22})\/([\w.@+-]+)(\/.*)?$/

// The person's running sites, opened in the app (server/site-proxy.ts, docs/LINKS.md « Your running sites »): weevils
// carries a dev server of any of their machines through its own address, keyed per site, sandboxed. Nothing published.
const siteProxy = new SiteProxy({
  secret: SECRET,
  machine: MACHINE.id,
  forbidden: [PORT, HOOK_PORT],
  remote: (m) => {
    const r = w.remotes.find((x) => x.machineId() === m || x.id === m)
    return r ? (r.online ? { url: r.url, headers: r.headers() } : null) : undefined
  },
  // The main machine, on its link with this machine's token; never an automation's jail.
  trusted: jobsTrusted,
})
/** Sites running on this machine (its software catalog, pages that answer in HTML). */
const sitesHere = async (): Promise<LocalSite[]> => localSites((await softwareCatalog(w)).items, [PORT, HOOK_PORT])

// Living-link pages (server/pages.ts, docs/LINKS.md): /p/<kind>/<slug> for the signed-in, keyed files for the sandbox.
const pages = new Pages({ dataDir: DATA_DIR, secret: SECRET, roots: [...PROJECT_ROOTS, INBOX_DIR] })
/** The icons of the sites links go to (server/link-icons.ts), kept beside the rest of weevils' data. */
const linkIcons = new LinkIcons({ dir: path.join(DATA_DIR, 'link-icons') })
setSiteMark((href) => pageMark(href, linkIcons))
pages.collections = collectionReaders({ ledger: () => w.ledger, automations: () => optimizers.recapAutos(), repositories: () => w.allRepos().filter((name) => { try { return macGuarded(w.repoDir(name)) || fs.existsSync(path.join(w.repoDir(name), '.git')) } catch { return false } }), sessions: () => w.snapshot().sessions })
for (const source of ['requests', 'automations', 'repositories'] as const) {
  try { pages.publishCollection(source, tr(PM)[source]) } catch (e) { console.error('[pages]', source, e) }
}
// The « pages » band (server/page-band.ts): the person's own pages, each built by a conversation in its own folder.
const pageBand = new PageBand({
  dataDir: DATA_DIR,
  root: MADE_PAGES_DIR,
  pages,
  start: (cwd, title, text) => w.create({ projectId: MISC, tool: 'claude', text, title, cwd }),
  url: (p) => `${(PUBLIC_URL || `http://127.0.0.1:${PORT}`).replace(/\/$/, '')}${p}`,
  local: `http://127.0.0.1:${PORT}`,
  resolve: (id) => w.sessionIdOf(id),
  // Where a proposal page stands (answered, being built): read when the band is, proposals made just below.
  proposal: (p, sessions) => proposals.status(p, sessions),
  changed: () => w.bump(),
})
w.pageBand = (sessions) => pageBand.list(sessions)
// Proposal pages (server/proposals.ts): a choice of the person's, drawn by the app; what is ticked goes back where it
// was asked, through the ledger.
const proposals = new Proposals({
  pages,
  sessions: () => w.snapshot().sessions,
  resolve: (id) => w.sessionIdOf(id),
  ledger: () => w.ledger,
  toSession: (id, text) => w.send(id, text, undefined, undefined, 'user'),
  toBoss: (text, brief) => w.sendMain(text, brief, 'device', { recorded: true }),
  talk: async (o) => {
    if (o.session) return (await w.sessionTalkNew(o.session, o)).id
    if (!w.sideTalks) throw new PageRefused(tr(PRM).noTalk)
    return w.sideTalks.create(o).id
  },
  say: async (talk, text) => {
    try {
      await w.sideTalkAct(talk, 'say', text)
      return true
    } catch {
      return false
    }
  },
  alive: (talk) => !!w.snapshot().sideTalks?.some((x) => x.id === talk) || !!w.snapshot().sessionTalks?.some((x) => x.id === talk),
  announce: (v) => foryou?.announcePage({ slug: v.slug, path: v.path, title: v.title, why: v.why, count: v.items.length, session: v.from.session }),
  pin: (slug) => { try { pageBand.add(slug) } catch { /* unpublished meanwhile */ } },
  changed: () => w.bump(),
})
w.proposals = proposals
let stylesheet: string | null | undefined
pages.extra = (slug, rest) => {
  if (rest !== '/weevils.json' && rest !== '/weevils.css') return undefined
  // The theme (colours, type, nothing else) is every page's to wear: a page follows the person's look (a Markdown page
  // always, server/page-markdown.ts). What weevils knows (weevils.json) is only a made page's.
  if (rest === '/weevils.json' && !pageBand.made(slug)) return undefined
  const snap = w.snapshot()
  // The person's own themes first (server/custom-layer.ts): a made page wears theirs too.
  if (rest === '/weevils.css') {
    const sheet = stylesheet === undefined ? (stylesheet = readStylesheet()) : stylesheet
    const own = customLayer.themesCss()
    return { type: 'text/css; charset=utf-8', body: themeCss(snap.theme, own ? `${own}\n${sheet ?? ''}` : sheet) }
  }
  let requests: unknown[] = []
  try { requests = pages.collections.requests?.() ?? [] } catch { /* the ledger is unreadable for now */ }
  return { type: 'application/json', body: JSON.stringify(pageData(snap, requests)) }
}
/** The address of a page, as a link to paste: the public one, else the one this request came by. */
const pageUrl = (req: http.IncomingMessage, p: string) => {
  const host = String(req.headers['x-forwarded-host'] ?? req.headers.host ?? `127.0.0.1:${PORT}`)
  const proto = String(req.headers['x-forwarded-proto'] ?? 'http')
  return `${(PUBLIC_URL || `${proto}://${host}`).replace(/\/$/, '')}${p}`
}

function serveSite(res: http.ServerResponse, key: string, repo: string, rest: string | undefined) {
  if (!siteKeyOk(SECRET, key)) return json(res, 404, { error: tr(M).unknownRoute })
  let dir: string
  try {
    dir = w.repoDir(repo)
  } catch (e) {
    return json(res, 404, { error: (e as Error).message })
  }
  if (rest === undefined) {
    res.writeHead(302, { location: `/api/site/${key}/${repo}/` })
    return res.end()
  }
  let rel: string
  try {
    rel = decodeURIComponent(rest)
  } catch {
    return json(res, 400, { error: tr(M).unknownRoute })
  }
  if (rel === '/' && !siteFile(dir, '/index.html') && siteFile(dir, '/dist/index.html')) {
    res.writeHead(302, { location: `/api/site/${key}/${repo}/dist/` })
    return res.end()
  }
  const file = siteFile(dir, rel)
  if (!file) return json(res, 404, { error: tr(M).unknownRoute })
  let stream: fs.ReadStream
  try {
    stream = openSiteFile(file)
  } catch {
    return json(res, 404, { error: tr(M).unknownRoute })
  }
  res.writeHead(200, {
    'content-type': MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
    'cache-control': 'no-cache',
    'content-security-policy': 'sandbox allow-scripts allow-forms allow-popups allow-modals',
    'x-content-type-options': 'nosniff',
    // The key is in the address: never sent on to what the page loads or links to.
    'referrer-policy': 'no-referrer',
  })
  stream.on('error', () => res.destroy()).pipe(res)
}

// ---------------------------------------------------------------- flux temps réel

// Each stream hears « version »; one opened with ?d=1 also hears the words being written as small deltas, masked like
// the snapshot (server/draft-stream.ts), and no version for a change that is only a draft growing.
const liveEvents = new LiveEvents(() => w.version, (text) => secrets.mask(text))
w.onChange((draftOnly) => liveEvents.changed(draftOnly))
w.onDraft((k, text) => liveEvents.draft(k, text))
// A heartbeat the app sees (a comment would not reach it): a stream silent longer than this is one the link holds
// back, and the app falls back to asking for the version (src/api.ts).
setInterval(() => liveEvents.beat(), 25_000)

// ---------------------------------------------------------------- API

type Handler = (req: http.IncomingMessage, res: http.ServerResponse, url: URL, params: string[]) => Promise<void> | void

const think = new ThinkStore(path.join(DATA_DIR, 'think.json'))
let thinkLayoutBusy = false
const routes: [string, RegExp, Handler][] = [
  // Capacity carries this machine's HOT signal (server/infra.ts pressure): the pool never picks a saturated machine.
  ...runnerRoutes(runner, json, jobsTrusted, process.env, capHere),
  ...(ORCHESTRATOR ? hubRoutes(hub, json, jobsTrusted, () => ({ id: MACHINE.id, name: w.snapshot().machines[0]?.name ?? MACHINE.id, hot: capHere().hot })) : []),
  ['POST', /^\/api\/think\/organise$/, async (req,res) => {
    const body=await readBody(req); const board=think.read();
    if(thinkLayoutBusy)return json(res,429,{error:'think_layout_busy'});
    if(body.revision!==board.revision)return json(res,409,{error:'think_conflict'});
    thinkLayoutBusy=true;
    try { json(res,200,await proposeThinkLayout(board,body,!THREADS&&relay.autoOnCodex()?modelRelay:undefined)) } catch { json(res,503,{error:'think_layout_unavailable'}) } finally { thinkLayoutBusy=false }
  }],
  ['GET', /^\/api\/think$/, (_req,res) => json(res,200,think.read())],
  ['PUT', /^\/api\/think$/, async (req,res) => {
    const body=await readBody(req,48 << 20);
    try { const saved=think.write(body);json(res,saved?200:409,saved ?? {error:'think_conflict'}) }
    catch { json(res,400,{error:'think_invalid'}) }
  }],
  // The chat apps connected to the weevbook (docs/spec/05-connector.md): listed, and revoked one by one, by app or all.
  ['GET', /^\/api\/connector$/, (_req, res) => json(res, 200, { enabled: !!connector, grants: connectorAuth?.list() ?? [] })],
  ['DELETE', /^\/api\/connector\/([\w-]+)$/, (_req, res, _url, [what]) => json(res, 200, { revoked: connectorAuth?.revoke(what) ?? 0 })],
  // Agent keys (server/agent-api.ts): listed without secrets, created from a signed-in browser only, revoked at once.
  ...agentKeyRoutes(agentKeys, { json, readBody, base: (req) => baseOf(req, PUBLIC_URL), connector: () => !!connector, enabled: () => ORCHESTRATOR, canCreate: hasRealDevice, activity: (id) => agentApi.activity(id) }),
  ['GET', /^\/api\/pages$/, (_req, res) => json(res, 200, { pages: pages.list() })],
  // A page made from a Markdown file, its words (server/pages.ts markdown): weevboss's thread draws it in the app's look.
  ['GET', /^\/api\/pages\/([a-z0-9-]{1,80})\/markdown$/, (_req, res, _url, [slug]) => {
    const markdown = pages.markdown(slug)
    return markdown === undefined ? json(res, 404, {}) : json(res, 200, { markdown })
  }],
  // The icon of a site a link goes to (server/link-icons.ts): fetched here once and kept, never by the phone.
  ['GET', /^\/api\/link-icon\/([a-z0-9.-]{1,253})$/, async (_req, res, _url, [host]) => {
    const icon = await linkIcons.get(host).catch(() => null)
    if (!icon) { res.writeHead(404, { 'cache-control': 'private, max-age=86400' }); return void res.end() }
    res.writeHead(200, iconHeaders(icon.type))
    res.end(icon.body)
  }],
  // weevils page (weevils-cli): a session or an automation on this machine publishes; never the phone.
  ['POST', /^\/api\/pages$/, async (req, res) => {
    if (!isLocal(req)) return json(res, 403, { error: tr(PM).localOnly })
    const b = await readBody(req)
    const from = trustedFrom(req, b) ?? undefined
    const at = (p: unknown) => path.resolve(typeof b.cwd === 'string' ? b.cwd : process.cwd(), String(p ?? ''))
    try {
      if (b.build === 'proposal') {
        // The session that ran the command (its id, as the CLI found it): the choice goes back to it.
        const v = proposals.publish(b.proposal, { caller: typeof b.session === 'string' ? b.session : undefined, from })
        return json(res, 200, { slug: v.slug, kind: 'proposal', title: v.title, path: v.path, url: pageUrl(req, v.path), recommended: v.items.filter((i) => i.recommended).map((i) => i.title) })
      }
      const parent = typeof b.parent === 'string' ? b.parent : undefined
      const page = b.build === 'machine' ? pages.publishMachine(from)
        : b.build === 'list' ? pages.publishList({ source: at(b.path), title: b.title, kind: b.kind, from, slug: b.slug, parent })
        : b.build === 'library' ? pages.publishLibrary({ roots: (Array.isArray(b.roots) ? b.roots : [b.path]).map(at), title: b.title, from, slug: b.slug, parent })
        : pages.publish({ path: at(b.path), title: b.title, kind: b.kind, from, slug: b.slug, parent })
      json(res, 200, { slug: page.slug, kind: page.kind, title: page.title, path: page.path, url: pageUrl(req, page.path) })
    } catch (e) {
      json(res, e instanceof PageRefused ? 400 : 500, { error: (e as Error).message })
    }
  }],
  // The pages band (server/page-band.ts): a new page from an idea (the app), a published page joining it or leaving it
  // (weevils page pin / unpin), and when a page's files last changed (its preview reloads).
  ['POST', /^\/api\/pages\/band$/, async (req, res) => {
    const b = await readBody(req)
    try {
      json(res, 200, await pageBand.make(b.idea))
    } catch (e) {
      json(res, e instanceof PageRefused ? 400 : e instanceof OutboxError ? e.status : 500, { error: (e as Error).message })
    }
  }],
  ['POST', /^\/api\/pages\/band\/pin$/, async (req, res) => {
    const b = await readBody(req)
    try {
      json(res, 200, pageBand.add(String(b.slug ?? '')))
    } catch (e) {
      json(res, e instanceof PageRefused ? 404 : 500, { error: (e as Error).message })
    }
  }],
  ['DELETE', /^\/api\/pages\/band\/([a-z0-9-]{1,80})$/, (_req, res, _url, [slug]) => json(res, 200, { ok: pageBand.drop(slug) })],
  ['GET', /^\/api\/pages\/band\/([a-z0-9-]{1,80})\/stamp$/, (_req, res, _url, [slug]) => json(res, 200, { stamp: pageBand.stamp(slug) })],
  // A proposal page (server/proposals.ts): read by the app, the CLI (the source, weevboss) and an automation's run;
  // the choice sent and an item explained by the person only, from the app.
  ['GET', /^\/api\/proposals$/, (_req, res) => json(res, 200, { proposals: proposals.list() })],
  ['GET', /^\/api\/pages\/([a-z0-9-]{1,80})\/proposal$/, (_req, res, _url, [slug]) => {
    const v = proposals.view(slug)
    json(res, v ? 200 : 404, v ?? { error: tr(PRM).notFound })
  }],
  ['POST', /^\/api\/pages\/([a-z0-9-]{1,80})\/proposal\/(send|explain)$/, async (req, res, _url, [slug, what]) => {
    if (!door.speaksForUser(req)) return json(res, 403, { error: tr(PRM).yours })
    const b = await readBody(req)
    try {
      json(res, 200, what === 'send' ? await proposals.send(slug, b.items) : await proposals.explain(slug, b.item, b.text))
    } catch (e) {
      json(res, e instanceof PageRefused ? 400 : e instanceof OutboxError ? e.status : 500, { error: (e as Error).message })
    }
  }],
  // A page deleted: from the app (a browser signed in with the access code, never a capture) or `weevils page rm`.
  // Unpublished and out of the band; nothing of the person's erased, a made page's conversation archived
  // (server/page-band.ts forget). weevils' own pages are refused: they come back at the next start.
  ['DELETE', /^\/api\/pages\/([a-z0-9-]{1,80})$/, (req, res, _url, [slug]) => {
    if (!isLocal(req) && !hasRealDevice(req)) return json(res, 403, { error: tr(PM).signedInOnly })
    try {
      const done = pageBand.forget(slug)
      if (!done) return json(res, 404, { error: tr(PM).gone })
      if (done.session) try { w.archive(done.session, true) } catch { /* its conversation is gone already */ }
      json(res, 200, { ok: true })
    } catch (e) {
      json(res, e instanceof PageRefused ? 409 : 500, { error: (e as Error).message })
    }
  }],
  ['GET', /^\/api\/preview\/target$/, (_req,res,url) => {
    const snapshot = w.snapshot()
    json(res,200,previewTarget(snapshot.projects,snapshot.sessions,{projectId:url.searchParams.get('projectId') ?? '',repo:url.searchParams.get('repo') || undefined,sessionId:url.searchParams.get('sessionId') || undefined}))
  }],
  ['POST', /^\/api\/login$/, async (req, res) => {
    const body = await readBody(req)
    // The right code always gets in; wrong ones wait, and are counted per real client address (server/login-limit.ts).
    const answer = logins.attempt(clientAddress(req), typeof body.secret === 'string' && sameCode(body.secret, SECRET))
    if (answer !== 'ok') {
      await new Promise((r) => setTimeout(r, 800))
      return json(res, answer === 'limited' ? 429 : 401, { error: tr(M).wrongCode })
    }
    issueDevice(req, res)
    claimSetup()
    json(res, 200, { ok: true })
  }],
  // A real browser on this machine opened the app without the login link: it becomes a device, so the user can write
  // to weevboss from it. Never a script (no browser user agent) nor an automated browser (navigator.webdriver, headless).
  ['POST', /^\/api\/login\/local$/, async (req, res) => {
    // A browser has no local token: the loopback and browser checks, and a process of this very user (never another
    // account's, never an automation's jail).
    if (!door.localClaimAllowed(req) || jailedPeer(req.socket) || !(await ownPeer(req.socket))) return json(res, 403, { error: tr(M).bossUserOnly })
    if (!hasDevice(req)) issueDevice(req, res)
    json(res, 200, { ok: true })
  }],
  // localClaim: a browser on this machine without a device may claim one (POST /api/login/local decides).
  ['GET', /^\/api\/me$/, (req, res) => json(res, 200, { authed: authed(req), device: hasDevice(req), ...(!hasDevice(req) && door.localClaimAllowed(req) ? { localClaim: true } : {}) })],
  ['POST', /^\/api\/logout$/, (req, res) => {
    const t = cookieToken(req)
    if (t) {
      tokens.delete(t)
      saveTokens()
    }
    res.setHeader('set-cookie', 'wv=; Path=/; Max-Age=0')
    json(res, 200, { ok: true })
  }],
  ['POST', /^\/api\/prefs$/, async (req, res) => {
    const body = await readBody(req)
    // Les autres machines suivent : leurs erreurs et leurs écrans remontent dans l'app. Relayé quand l'app parle
    // (passe par le proxy) ou quand la langue change : deux machines qui se lisent l'une l'autre ne se renvoient
    // pas la requête sans fin (le relais arrive en local et ne change plus rien).
    // chosen : langue choisie dans les réglages de l'app, la seule qui change celle de l'installation (jamais celle
    // d'un navigateur : un weevils installé en anglais reste en anglais ouvert sur un téléphone en français).
    const chosen = body.chosen === true
    const changed = setLang(body.lang, chosen)
    if (changed || !isLocal(req)) for (const r of w.remotes) if (r.online) void r.call('POST', '/api/prefs', { lang: body.lang, chosen }).catch(() => undefined)
    json(res, 200, { ok: true })
  }],
  // The person's time zone (server/user-time.ts): weevboss's « right now », the thread, the ledger and every « today »
  // read it. Their app tells its own at each visit (device); Settings may pick one (chosen; null: back to the app's).
  // Only a signed-in, non-automated browser speaks for them (a test browser runs in the machine's UTC); another machine
  // takes the main one's, for the times its own commands print.
  ['GET', /^\/api\/prefs\/tz$/, (_req, res) => json(res, 200, tzState())],
  ['POST', /^\/api\/prefs\/tz$/, async (req, res) => {
    const b = await readBody(req)
    const fromMain = !ORCHESTRATOR && isLocal(req) && !jailedPeer(req.socket)
    if (!door.speaksForUser(req) && !fromMain) return json(res, 403, { error: tr(M).tzAppOnly })
    if (b?.device !== undefined && !validTz(b.device)) return json(res, 400, { error: tr(M).badTimeZone })
    if (b?.chosen !== undefined && b.chosen !== null && !validTz(b.chosen)) return json(res, 400, { error: tr(M).badTimeZone })
    const was = userTz()
    if (b?.device !== undefined) noteDeviceTz(b.device)
    if (b?.chosen !== undefined) chooseTz(b.chosen)
    if (userTz() !== was) console.log(`[prefs] time zone ${was} → ${userTz()}`)
    const st = tzState()
    if (ORCHESTRATOR) for (const r of w.remotes) if (r.online) void r.call('POST', '/api/prefs/tz', { ...(st.device ? { device: st.device } : {}), chosen: st.chosen ? st.tz : null }).catch(() => undefined)
    json(res, 200, st)
  }],
  // A secondary machine follows the main one's permission choice (server/ask-follow.ts): only the main machine sends it,
  // through the tunnel with this machine's local token; never a jailed process. The main machine keeps its own.
  ['POST', /^\/api\/machine\/ask$/, async (req, res) => {
    if (!isLocal(req) || jailedPeer(req.socket)) return json(res, 403, { error: tr(PM).localOnly })
    if (ORCHESTRATOR) return json(res, 409, { error: 'main machine' }) // i18n-ignore: machine-to-machine answer
    const b = await readBody(req)
    if (typeof b?.ask !== 'boolean') return json(res, 400, { error: 'bad request' }) // i18n-ignore: machine-to-machine answer
    const r = followAsk(b.ask, { writeConfig, keepSkip: w.modes.anyAuto() })
    if (r.changed) {
      console.log(`[machine] permission prompts ${r.ask ? 'on' : 'off'}, as on the main machine`)
      w.bump()
    }
    json(res, 200, r)
  }],
  // How agents work, for every machine (Your factory > Intelligence > Agents): on their own (the default) or asking
  // first. Main machine only; the others follow over their link (Remote.followAsk). Letting them work on their own is a
  // signed-in browser's tap only, never a script's or an agent's (server/boss-door.ts); asking first, anyone signed in.
  ['POST', /^\/api\/factory\/agents$/, async (req, res) => {
    if (!ORCHESTRATOR) return json(res, 404, { error: tr(M).unknownRoute })
    const b = await readBody(req)
    if (typeof b?.ask !== 'boolean') return json(res, 400, { error: tr(M).badMode })
    if (!b.ask && !door.speaksForUser(req)) return json(res, 403, { error: tr(M).agentsAppOnly })
    const r = chooseAgents(b.ask)
    if (r.refused) return json(res, 409, { error: tr(M).agentsRoot })
    json(res, 200, { ok: true, agents: agentsChoice() })
  }],
  // A session's own choice (null: back to the global one), from its page; one of another machine is set there
  // (core setAgentMode). Letting it work on its own: as above, a signed-in browser's tap only; on another machine,
  // the main one's call through their link (the way it sends the global choice).
  ['POST', /^\/api\/sessions\/([^/]+)\/agent-mode$/, async (req, res, _u, [raw]) => {
    const b = await readBody(req)
    const mode = b?.mode === null ? null : isAgentMode(b?.mode) ? b.mode : undefined
    if (mode === undefined) return json(res, 400, { error: tr(M).badMode })
    const id = decodeURIComponent(raw)
    const freed = mode === 'auto' || (mode === null && !askPermissions())
    const fromMain = !ORCHESTRATOR && isLocal(req) && !jailedPeer(req.socket)
    if (freed && !door.speaksForUser(req) && !fromMain) return json(res, 403, { error: tr(M).agentsAppOnly })
    json(res, 200, await w.setAgentMode(id, mode))
  }],
  // Claude's sign-in on this secondary machine, driven from weevboss's thread on the main one (server/machine-claude.ts):
  // only the main machine calls it, through the tunnel with this machine's local token; never a jailed process.
  ['POST', /^\/api\/machine\/claude\/(login|code)$/, async (req, res, _url, m) => {
    if (!isLocal(req) || jailedPeer(req.socket)) return json(res, 403, { error: tr(PM).localOnly })
    if (ORCHESTRATOR) return json(res, 409, { error: 'main machine' }) // i18n-ignore: machine-to-machine answer
    // The person asked, from the main machine, for Claude here: their choice of it (server/ai-consent.ts takeFromMain).
    if (takeFromMain(['claude'], 'claude', ORCHESTRATOR)) w.bump()
    const r = await machineClaude(m[0] as 'login' | 'code', await readBody(req).catch(() => ({})), setup.claudeHereDriver())
    json(res, r.status, r.body)
  }],
  // Settings → Version (server/updates.ts, docs/updates.md): the version, the one before, when updates come; POST
  // { mode: auto | ask | off } (the older { on } still works); « Update now » and « Go back » start weevils-update.
  ['GET', /^\/api\/updates$/, (_req, res) => json(res, 200, versionInfo())],
  ['POST', /^\/api\/updates$/, async (req, res) => {
    const b = await readBody(req).catch(() => ({}))
    const mode = b?.mode === 'auto' || b?.mode === 'ask' || b?.mode === 'off' ? b.mode : b?.on === false ? 'off' : b?.on === true ? 'auto' : null
    if (!mode) return json(res, 400, { error: 'update_mode' })
    setUpdateMode(mode)
    w.bump()
    json(res, 200, { ...versionInfo(), on: mode !== 'off' })
  }],
  ['POST', /^\/api\/updates\/(now|previous|keep|drop|mine|rebuild|to)$/, async (req, res, _url, m) => {
    // A person's tap from a signed-in device, never an agent's process or a capture token.
    if (!hasRealDevice(req) || jailedPeer(req.socket)) return json(res, 403, { error: tr(M).bossUserOnly })
    // « Go back to this version »: the row's commit, checked against the history here and again by weevils-update.
    const head = m[1] === 'to' ? (await readBody(req).catch(() => ({})))?.head : undefined
    const r = requestUpdate(m[1] as UpdateAsk, undefined, versionInfo(), typeof head === 'string' ? head : undefined)
    w.bump()
    json(res, r.ok ? 202 : 409, r.ok ? versionInfo() : r)
  }],
  // « Reapply my changes »: the person's own agent brings back what an update set aside (server/reapply.ts). The same
  // tap rule: a signed-in device, never an agent's process.
  ['POST', /^\/api\/updates\/reapply$/, async (req, res) => {
    if (!hasRealDevice(req) || jailedPeer(req.socket)) return json(res, 403, { error: tr(M).bossUserOnly })
    const r = await startReapply(reapplyDeps(), false)
    w.bump()
    json(res, r.ok ? 202 : 409, r.ok ? versionInfo() : r)
  }],
  // The updater's health check: this process and the build it serves (local callers only, server/weevils-update).
  ['GET', /^\/api\/health$/, (req, res) => (isLocal(req) ? json(res, 200, updateHealth(DIST_DIR)) : json(res, 403, { error: tr(PM).localOnly }))],
  // Sleep mode: { on, since, last } ; POST { on: boolean }.
  ['GET', /^\/api\/sleep$/, (_req, res) => (w.sleep ? json(res, 200, w.sleep.state()) : json(res, 404, { error: 'sleep_unavailable' }))],
  ['POST', /^\/api\/sleep$/, async (req, res) => {
    const b = await readBody(req).catch(() => ({}))
    if (typeof b?.on !== 'boolean') return json(res, 400, { error: 'sleep_on_boolean' })
    if (!w.sleep) return json(res, 404, { error: 'sleep_unavailable' })
    json(res, 200, w.sleep.set(b.on))
  }],
  // The shared theme: { theme } ; POST { theme } (a theme of the app), every device follows through the snapshot.
  // The person's own layer (server/custom-layer.ts, docs/updates.md): what it holds and why a file was left out, then
  // its sheets, each served only when it passed the checks. The app loads them after its own (src/custom-layer.ts).
  ['GET', /^\/api\/custom$/, (_req, res) => json(res, 200, customLayer.manifest(true))],
  ['GET', /^\/api\/custom\/(style\.css|themes\/my-[a-z0-9][a-z0-9-]{0,20}\.css)$/, (req, res, _url, m) => {
    const css = customLayer.file(m[1])
    if (css === null) return json(res, 404, { error: 'not_in_layer' })
    const etag = `"${crypto.createHash('sha256').update(css).digest('hex').slice(0, 16)}"`
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, { etag, 'cache-control': 'no-cache' }); return res.end() }
    res.writeHead(200, { 'content-type': 'text/css; charset=utf-8', 'cache-control': 'no-cache', etag, 'x-content-type-options': 'nosniff' })
    res.end(css)
  }],
  // The person's own files, from their column (server/own-files.ts): their config folder and their layer, and on anyone's
  // install but the author's, their weevils' code (the install's checkout) as « weevils/ »; each file
  // open, masked (settings: names only) or its name only (keys). Their app only, never an agent or a script.
  ['GET', /^\/api\/me\/files$/, (req, res) => {
    if (!door.speaksForUser(req)) return json(res, 403, { error: tr(PRM).yours })
    json(res, 200, { files: ownFileList(ownDirs()) })
  }],
  // The same folder as the person reads it (« Your setup »): plain facts, never a file name, a backup or a value.
  ['GET', /^\/api\/me\/overview$/, (req, res) => {
    if (!door.speaksForUser(req)) return json(res, 403, { error: tr(PRM).yours })
    json(res, 200, ownOverview(ownDirs()))
  }],
  ['GET', /^\/api\/me\/file$/, (req, res, url) => {
    if (!door.speaksForUser(req)) return json(res, 403, { error: tr(PRM).yours })
    try { json(res, 200, readOwnFile(url.searchParams.get('path') ?? '', ownDirs())) } catch (e) { json(res, 404, { error: (e as Error).message }) }
  }],
  // The photo on the person's own column (server/own-column.ts): their own file, else their GitHub picture kept here.
  ['GET', /^\/api\/me\/avatar$/, (_req, res) => {
    const a = avatarFile()
    if (!a) return json(res, 404, { error: 'no_avatar' }) // i18n-ignore: machine code
    res.writeHead(200, { 'content-type': a.type, 'cache-control': 'private, max-age=604800', 'x-content-type-options': 'nosniff' })
    fs.createReadStream(a.file).on('error', () => res.destroy()).pipe(res)
  }],
  // What waits for the next version, on weevils' author's install only (server/release-notes.ts): the last release
  // and the changelog's headlines on this checkout since. Kept a minute: git is asked at most that often.
  ['GET', /^\/api\/release-notes$/, (_req, res) => (isAuthor() ? json(res, 200, notesNow()) : json(res, 404, { error: 'not_author' }))], // i18n-ignore: machine code
  ['GET', /^\/api\/theme$/, (_req, res) => json(res, 200, { theme: w.theme?.get() ?? null })],
  ['POST', /^\/api\/theme$/, async (req, res) => {
    const b = await readBody(req).catch(() => ({}))
    if (!w.theme?.set(b?.theme)) return json(res, 400, { error: 'theme_unknown' })
    w.bump()
    json(res, 200, { theme: w.theme.get() })
  }],
  // An agent's explicit reaction on one of the person's messages (`weevils react`, server/reactions.ts): this machine only.
  ['POST', /^\/api\/react$/, async (req, res) => {
    if (!isLocal(req) || jailedPeer(req.socket)) return json(res, 403, { error: tr(PM).localOnly })
    const b = await readBody(req).catch(() => ({})) as { emoji?: unknown; session?: unknown; message?: unknown; from?: unknown }
    try {
      json(res, 200, await w.react(String(b.emoji ?? ''), { session: typeof b.session === 'string' && b.session ? b.session : undefined, message: typeof b.message === 'string' ? b.message : undefined, by: typeof b.from === 'string' ? b.from : undefined }))
    } catch (e) {
      json(res, 400, { error: (e as Error).message })
    }
  }],
  ['GET', /^\/api\/snapshot$/, (_req, res) => json(res, 200, w.snapshot())],
  // A secret masked in a conversation, for the copy control the person tapped (src/ui/secret.tsx): to the clipboard,
  // never shown. Only a browser signed in with the access code asks it.
  ['GET', /^\/api\/secret\/([a-z0-9]{4,32})$/, (req, res, _u, [id]) => {
    const value = hasRealDevice(req) ? secrets.get(id) : undefined
    value === undefined ? json(res, 404, { error: tr(M).secretGone }) : json(res, 200, { value })
  }],
  ['GET', /^\/api\/version$/, (_req, res) => json(res, 200, { version: w.version })],
  ['GET', /^\/api\/events$/, (_req, res, u) => {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no' })
    liveEvents.open(res, u.searchParams.get('d') === '1')
    _req.on('close', () => liveEvents.close(res))
  }],
  ['GET', /^\/api\/sessions\/([^/]+)$/, async (_req, res, _u, [id]) => {
    const d = await w.detailAny(decodeURIComponent(id))
    d ? json(res, 200, d) : json(res, 404, { error: tr(M).sessionNotFound })
  }],
  // The older part of a thread, a page at a time, as the app scrolls back (server/older.ts).
  ['GET', /^\/api\/sessions\/([^/]+)\/older$/, async (_req, res, u, [id]) => {
    const p = await w.olderAny(decodeURIComponent(id), beforeOf(u.searchParams))
    p ? json(res, 200, p) : json(res, 404, { error: tr(M).sessionNotFound })
  }],
  ['GET', /^\/api\/main\/older$/, (_req, res, u) => json(res, 200, w.mainOlder(beforeOf(u.searchParams)))],
  ['GET', /^\/api\/sessions\/([^/]+)\/subagents\/([^/]+)$/, async (_req, res, _u, [id, subId]) => {
    const d = await w.subagentAny(decodeURIComponent(id), decodeURIComponent(subId))
    d ? json(res, 200, d) : json(res, 404, { error: tr(M).subagentNotFound })
  }],
  ['GET', /^\/api\/sessions\/([^/]+)\/screen$/, async (_req, res, _u, [id]) => json(res, 200, { screen: await w.screen(decodeURIComponent(id)) })],
  ['POST', /^\/api\/sessions\/([^/]+)\/send(-interrupt)?$/, async (req, res, u, [id, priority]) => {
    const body = await readBody(req)
    door.guard(req, u.pathname.replace(/\/send-interrupt$/, '/send'), body)
    // « from » (weevils, ou un auteur déclaré) n'est accepté que d'une requête locale (l'orchestrateur, la commande weevils), jamais du téléphone.
    const from = trustedFrom(req, body, sourceAuthor)
    if (from && flagOnly(String(body.text ?? ''))) return json(res, 400, { error: tr(M).flagOnly(String(body.text).trim().slice(0, 40)) })
    // A signed brief: the thread shows its spoken line (--say), or one written for it (server/brief-says.ts).
    if (from) saysFor(String(body.text ?? ''), body.say)
    const interrupt = !!priority
    if (interrupt && (jailedPeer(req.socket) || (!isLocal(req) && !door.speaksForUser(req)))) return json(res, 403, { error: tr(M).bossUserOnly })
    json(res, 200, await w.send(decodeURIComponent(id), String(body.text ?? ''), from, trustedSource(req,body,sourceAuthor), requestOrigin(req, body, from), body.safeResume === true, interrupt))
  }],
  // Reply suggestions in weevboss's box, for its reply `after` (server/reply-suggestions.ts). Off, stale or failed: none.
  ['GET', /^\/api\/main\/suggestions$/, async (_req, res, u) => {
    const after = u.searchParams.get('after')?.slice(0, 200) ?? ''
    json(res, 200, after ? (await w.mainSuggestions(after)) ?? { items: [] } : { items: [] })
  }],
  // The lens picked from the box's bulb: off, auto, entrepreneur, learner. Read by every device; set by the person only.
  ['GET', /^\/api\/main\/suggestions\/mode$/, async (_req, res) => json(res, 200, w.suggestionMode())],
  ['POST', /^\/api\/main\/suggestions\/mode$/, async (req, res) => {
    if (jailedPeer(req.socket)) return json(res, 403, { error: tr(M).bossUserOnly })
    const mode = (await readBody(req))?.mode as SuggestionMode
    if (!MODES.includes(mode)) return json(res, 400, { error: 'mode' }) // i18n-ignore: API error code
    json(res, 200, w.setSuggestionMode(mode))
  }],
  // What the person did with them: shown, picked, sent as is, reworded, their own message instead. Never an agent's.
  ['POST', /^\/api\/main\/suggestions\/event$/, async (req, res) => {
    if (jailedPeer(req.socket)) return json(res, 403, { error: tr(M).bossUserOnly })
    const e = readEvent(await readBody(req))
    if (e) w.mainSuggestionEvent(e)
    json(res, 200, { ok: true })
  }],
  // What happened in weevboss's thread while the person was away, for the card the app folds it into (server/thread-digest.ts).
  ['POST', /^\/api\/main\/digest$/, async (req, res) => {
    const body = await readBody(req)
    const ids = Array.isArray(body?.ids) ? body.ids.filter((x: unknown): x is string => typeof x === 'string').slice(0, 60) : []
    json(res, 200, { summary: ids.length ? await w.mainDigest(ids) : null })
  }],
  // The one clean line beside a reply that says what it answers (server/quote-lines.ts).
  ['POST', /^\/api\/main\/quote-line$/, async (req, res) => {
    const body = await readBody(req)
    const id = typeof body?.id === 'string' ? body.id.slice(0, 200) : ''
    json(res, 200, { line: id ? await w.mainQuoteLine(id) : null })
  }],
  ['POST', /^\/api\/sessions\/([^/]+)\/attach$/, async (req, res, u, [id]) => {
    const body = await readBody(req, ATTACH_BODY)
    door.guard(req, u.pathname, body)
    const files = Array.isArray(body.files) ? body.files.filter((f: any) => typeof f?.data === 'string').map((f: any) => ({ name: String(f.name ?? 'photo'), type: String(f.type ?? 'image/jpeg'), data: String(f.data) })) : []
    json(res, 200, await w.attach(decodeURIComponent(id), String(body.text ?? ''), files, originOf(req, body)))
  }],
  ['GET', /^\/api\/voices$/, async (_req, res) => json(res, 200, cartesia() ? { enabled: true, voices: await cartesiaVoices(), current: w.voiceId } : { enabled: false, voices: [] })],
  ['POST', /^\/api\/voices$/, async (req, res) => {
    w.setVoice(String((await readBody(req)).id ?? '') || undefined)
    json(res, 200, { ok: true })
  }],
  ['POST', /^\/api\/devil$/, async (req, res) => json(res, 200, await w.devil(String((await readBody(req)).text ?? '')))],
  // Never through the outbox or a local agent. Challenges belong to this signed-in browser.
  ['GET', /^\/api\/connections$/, async (req, res, url) => {
    if (!hasRealDevice(req)) return json(res, 403, { error: tr(M).signInRequired })
    res.setHeader('Cache-Control', 'no-store')
    json(res, 200, await setup.connections.list(cookieToken(req)!, url.searchParams.get('keys') === '1'))
  }],
  ['POST', /^\/api\/connections$/, async (req, res) => {
    if (!hasRealDevice(req) || !req.headers['content-type']?.startsWith('application/json')) return json(res, 403, { error: tr(M).signInRequired })
    res.setHeader('Cache-Control', 'no-store')
    const result = await setup.connections.act(cookieToken(req)!, await readBody(req, 16 << 10))
    if (!result) return json(res, 400, { error: tr(S).badBrick })
    json(res, 200, result)
  }],
  // ---- Accueil et branchements : weevboss guide dans son fil (server/setup.ts, src/ui/setup.tsx).
  ['GET', /^\/api\/setup$/, async (_req, res) => {
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' })
    res.end((await setup.report()) + '\n')
  }],
  ['GET', /^\/api\/setup\/install$/, async (_req, res) => {
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' })
    res.end(installPlan(await setup.detect(true)) + '\n')
  }],
  ['POST', /^\/api\/setup\/welcome$/, async (req, res) => {
    const b = await readBody(req)
    const mid = await setup.welcome(asDevice(b.device), b.fromConnections === true)
    json(res, 200, { ok: true, ...(mid ? { mid } : {}) })
  }],
  ['POST', /^\/api\/setup\/provider$/, async (req, res) => {
    const b = await readBody(req)
    if (b.tool !== 'claude' && b.tool !== 'codex') return json(res, 400, { error: tr(S).badBrick })
    const flow = await setup.chooseProvider(b.tool, b.device ? asDevice(b.device) : undefined)
    json(res, 200, { ok: true, flow, said: setup.lastSaid ?? undefined, open: setup.takeOpen() })
  }],
  ['POST', /^\/api\/setup\/ask$/, async (req, res) => {
    const b = await readBody(req)
    if (!isBrick(b.brick)) return json(res, 400, { error: tr(S).badBrick })
    const again = b.again === true && (b.brick === 'claude' || b.brick === 'codex')
    // Another computer's line, with what to bring of its history (weevils setup ask machine --since … | --match … | --all).
    const bring = b.brick === 'machine' ? { since: typeof b.since === 'string' ? b.since : undefined, match: typeof b.match === 'string' ? b.match : undefined, all: b.all === true } : {}
    // Claude's sign-in on another machine of yours (weevils setup ask claude <machine>): its link, its code pasted here.
    if (b.brick === 'claude' && typeof b.machine === 'string' && b.machine && b.machine !== MACHINE.id) {
      if (!(await setup.claudeOn(b.machine))) return json(res, 400, { error: tr(S).badBrick })
      return json(res, 200, { ok: true, flow: false, said: setup.lastSaid ?? undefined, open: setup.takeOpen() })
    }
    const flow = await setup.ask(b.brick, b.device ? asDevice(b.device) : undefined, again, bring)
    json(res, 200, { ok: true, flow, said: setup.lastSaid ?? undefined, open: setup.takeOpen() })
  }],
  // The onboarding's sync line (« 35% on your GitHub »): how many of this machine's conversations are in the vault.
  ['GET', /^\/api\/setup\/sync$/, async (_req, res) => {
    json(res, 200, await syncProgress())
  }],
  // « Pick conversations » (weevbook/consent.ts): this machine's conversations, title and date, to tick; the button
  // keeps the ones ticked. Keeping them is the person's own yes: a signed-in browser's tap only, never an agent's call.
  ['GET', /^\/api\/setup\/convs$/, async (_req, res) => {
    json(res, 200, setup.convsList())
  }],
  ['POST', /^\/api\/setup\/convs$/, async (req, res) => {
    if (!door.speaksForUser(req)) return json(res, 403, { error: tr(M).bossUserOnly })
    const b = await readBody(req, 1 << 20)
    const keys = Array.isArray(b.keys) ? b.keys.filter((k: unknown): k is string => typeof k === 'string').slice(0, 1000) : []
    const ok = await setup.convsPicked(keys)
    json(res, ok ? 200 : 400, ok ? { ok: true, said: setup.lastSaid ?? undefined } : { error: tr(S).badBrick })
  }],
  // A link in weevboss's words (/#do=github | codex | server | later | recovery | tour… | try.<example>): what the person tapped.
  ['POST', /^\/api\/setup\/do$/, async (req, res) => {
    const b = await readBody(req)
    if (typeof b.action !== 'string') return json(res, 400, { error: tr(S).badBrick })
    // An example to try speaks to weevboss as the person: a signed-in browser's tap only (server/boss-door.ts).
    // Keeping the conversations (convs.all, convs.since) is the person's own yes too.
    if ((b.action.startsWith('try.') || ['convs.all', 'convs.since'].includes(b.action)) && !door.speaksForUser(req)) return json(res, 403, { error: tr(M).bossUserOnly })
    // said: the line this tap made weevils write, or the one it points at again (the app brings it into view); never
    // one left from an earlier tap when this one says nothing.
    setup.lastSaid = null
    const ok = await setup.act(b.action, b.device ? asDevice(b.device) : undefined)
    json(res, ok ? 200 : 400, ok ? { ok: true, said: setup.lastSaid ?? undefined } : { error: tr(S).badBrick })
  }],
  // The onboarding lab (server/lab.ts), off unless WEEVILS_LAB_DIR is set: the remarks and what changed, a remark, undo/keep/reset.
  ['GET', /^\/api\/lab$/, async (_req, res) => json(res, 200, lab ? lab.state() : { on: false, items: [] })],
  ['POST', /^\/api\/lab\/remark$/, async (req, res) => {
    if (!lab) return json(res, 404, { error: 'off' }) // i18n-ignore: a dev tool's answer, never shown
    const b = await readBody(req, 48 << 20)
    const text = typeof b.text === 'string' ? b.text : ''
    const files = Array.isArray(b.files) ? b.files : []
    // Captures come as their path in the library ((photo: /…) in the words), files as themselves.
    const pictures = [
      ...[...text.matchAll(/\(photo\s*:\s*(\/[^)\n]+)\)/g)].map((m) => m[1].trim()).filter((f) => f.startsWith(HOME + '/') && fs.existsSync(f)).map((f) => ({ name: path.basename(f), data: fs.readFileSync(f) })),
      ...files.filter((f: { data?: unknown }) => typeof f?.data === 'string').map((f: { name?: string; data: string }) => ({ name: String(f.name ?? 'file.png'), data: Buffer.from(f.data, 'base64') })),
    ]
    const words = text.replace(/\(photo\s*:\s*\/[^)\n]+\)/g, '').replace(/⟦[^⟧]*⟧/g, '').trim()
    if (!words && !pictures.length) return json(res, 400, { error: 'empty' }) // i18n-ignore: a dev tool's answer, never shown
    const context = Array.isArray(b.context) ? b.context.filter((x: unknown) => typeof x === 'string').map((x: string) => x.slice(0, 1500)) : []
    json(res, 200, { ok: true, id: lab.remark(words, context, pictures) })
  }],
  ['POST', /^\/api\/lab\/(undo|keep|reset)$/, async (req, res, _url, m) => {
    if (!lab) return json(res, 404, { error: 'off' }) // i18n-ignore: a dev tool's answer, never shown
    const b = await readBody(req)
    lab.request(m[0] as 'undo' | 'keep' | 'reset', typeof b.id === 'string' ? b.id : undefined)
    json(res, 200, { ok: true })
  }],
  // « weevils setup github »: GitHub's device sign-in, its code and link said in weevboss's thread. From the machine only.
  ['POST', /^\/api\/setup\/github$/, async (req, res) => {
    if (!isLocal(req)) return json(res, 403, { error: tr(S).localOnly })
    json(res, 200, { ok: true, state: await setup.githubDevice(), said: setup.lastSaid ?? undefined })
  }],
  // « weevils setup npm »: npm's web sign-in, its one link said in weevboss's thread. From the machine only.
  ['POST', /^\/api\/setup\/npm$/, async (req, res) => {
    if (!isLocal(req)) return json(res, 403, { error: tr(S).localOnly })
    json(res, 200, { ok: true, state: await setup.npmLogin(), said: setup.lastSaid ?? undefined })
  }],
  // A key or a token an agent needs (the chip tapped in the app, or « weevils setup key NAME » from the machine):
  // found on this machine, a sign-in by link, or the masked field as the last resort (shared/key-sources.ts).
  ['POST', /^\/api\/setup\/key\/ask$/, async (req, res) => {
    const b = await readBody(req, 4 << 10)
    if (!isSecretName(b.name)) return json(res, 400, { error: tr(S).badKey })
    const state = await setup.askKey(b.name, b.by === 'agent' && isLocal(req) ? 'agent' : 'app')
    json(res, 200, { ok: true, state, said: setup.lastSaid ?? undefined })
  }],
  ['POST', /^\/api\/setup\/apply$/, async (req, res) => {
    const b = await readBody(req, 64 << 10)
    if (!isBrick(b.brick) || typeof b.values !== 'object' || !b.values) return json(res, 400, { error: tr(S).badBrick })
    await setup.apply(b.brick, Object.fromEntries(Object.entries(b.values as Record<string, unknown>).map(([k, v]) => [k, String(v ?? '')])))
    json(res, 200, { ok: true, said: setup.lastSaid ?? undefined })
  }],
  // Un secret demandé par un agent : la valeur ne fait que passer (jamais renvoyée, jamais journalisée).
  ['POST', /^\/api\/setup\/key$/, async (req, res) => {
    const b = await readBody(req, 16 << 10)
    if (!isSecretName(b.name) || typeof b.value !== 'string') return json(res, 400, { error: tr(S).badKey })
    await setup.saveKey(b.name, b.value)
    json(res, 200, { ok: true, said: setup.lastSaid ?? undefined })
  }],
  ['POST', /^\/api\/setup\/done$/, async (req, res) => {
    const b = await readBody(req)
    if (!isBrick(b.brick)) return json(res, 400, { error: tr(S).badBrick })
    await setup.done(b.brick)
    json(res, 200, { ok: true })
  }],
  ['POST', /^\/api\/setup\/mark$/, async (req, res) => {
    const id = String((await readBody(req)).id ?? '')
    if (!/^[a-z][a-zA-Z0-9:-]{0,40}$/.test(id)) return json(res, 400, { error: tr(S).badBrick })
    setup.mark(id)
    json(res, 200, { ok: true })
  }],
  // « weevils capture » : a short-lived sign-in for a headless browser, so an agent records the app without ever
  // reading the access code. Local only; it never speaks as the user (boss door) and lapses in minutes.
  ['POST', /^\/api\/capture\/token$/, async (req, res) => {
    if (!isLocal(req)) return json(res, 403, { error: tr(S).localOnly })
    json(res, 200, { token: captures.mint(), ttl: CAPTURE_TTL_MS })
  }],
  // « weevils address »: the stable address (server/stable-address.ts). Seen by the app; claimed or given back from
  // this machine only (weevboss, the install), never from the phone.
  ['GET', /^\/api\/address$/, async (_req, res) => json(res, 200, address.status())],
  ['POST', /^\/api\/address\/claim$/, async (req, res) => {
    const b = await readBody(req)
    if (!isLocal(req)) return json(res, 403, { error: tr(S).localOnly })
    const r = await address.claim(String(b.handle ?? '').trim().toLowerCase())
    json(res, r.ok ? 200 : r.error === 'taken' ? 409 : r.error === 'invalid' ? 400 : 503, r.ok ? { handle: r.handle, url: r.url } : r)
  }],
  ['POST', /^\/api\/address\/release$/, async (req, res) => {
    if (!isLocal(req)) return json(res, 403, { error: tr(S).localOnly })
    json(res, 200, { released: await address.release() })
  }],
  // The engine weevboss runs on (server/boss-engine.ts): its quiet label (src/ui/engine-label.tsx), the settings line,
  // or « weevils engine chatgpt » from its turn. No sign-in flow, no word in the thread.
  ['POST', /^\/api\/boss\/engine$/, async (req, res) => {
    const b = await readBody(req)
    try {
      const engine = chooseEngine(b.engine, writeConfig, (t) => { const s = providerStatus(t); return s.installed && s.logged })
      w.bump()
      json(res, 200, { ok: true, engine })
    } catch (e) {
      if (!(e instanceof EngineError)) throw e
      json(res, e.connect ? 409 : 400, { error: e.message, ...(e.connect ? { connect: e.connect } : {}) })
    }
  }],
  // « weevils config set » : seulement depuis la machine (weevboss), seulement les clés prévues.
  ['POST', /^\/api\/setup\/config$/, async (req, res) => {
    const b = await readBody(req)
    if (!isLocal(req)) return json(res, 403, { error: tr(S).localOnly })
    if (!isSetupKey(b.key)) return json(res, 400, { error: tr(S).badKey })
    writeConfig({ [b.key]: String(b.value ?? '') })
    w.bump()
    json(res, 200, { ok: true })
  }],
  ['GET', /^\/api\/setup\/qr\.svg$/, async (req, res) => {
    const svg = await new Promise<string>((resolve) => {
      const p = spawn(which('qrencode') ?? 'qrencode', ['-t', 'SVG', '-m', '1', '-o', '-', loginLink(req)], { stdio: ['ignore', 'pipe', 'ignore'] })
      let out = ''
      p.stdout.on('data', (c) => (out += c))
      p.on('error', () => resolve(''))
      p.on('close', (code) => resolve(code === 0 ? out : ''))
    })
    if (!svg) return json(res, 404, { error: tr(S).noQr })
    res.writeHead(200, { 'content-type': 'image/svg+xml', 'cache-control': 'no-store' })
    res.end(svg)
  }],
  ['GET', /^\/api\/setup\/link$/, async (req, res) => json(res, 200, { link: loginLink(req) })],
  // ---- Voix rapide : son en flux, accroches en cache, enregistrement envoyé en morceaux, mesures.
  ['GET', /^\/api\/speak\/stream$/, async (_req, res, url) => {
    const text = url.searchParams.get('text') ?? ''
    if (rawEngineeringNotice('', text)) return json(res, 400, { error: tr(FY).technicalPost })
    return speakStream(res, text, url.searchParams.get('oral') === '1', voiceParam(url.searchParams.get('voice')))
  }],
  ['GET', /^\/api\/voice\/cue$/, async (_req, res) => {
    const mp3 = await cue(w.voiceId, w.speakerLang())
    res.writeHead(200, { 'content-type': 'audio/mpeg', 'content-length': mp3.length, 'cache-control': 'no-store' })
    res.end(mp3)
  }],
  ['POST', /^\/api\/voice\/chunk$/, async (req, res) => {
    const b = await readBody(req, 8 << 20)
    addChunk(String(b.id), Number(b.seq), String(b.type ?? 'audio/mp4'), String(b.data ?? ''))
    json(res, 200, { ok: true })
  }],
  ['POST', /^\/api\/voice\/finish$/, async (req, res) => {
    const b = await readBody(req)
    json(res, 200, { text: await finishUpload(String(b.id), b.lang, b.expectedChunks) })
  }],
  ['POST', /^\/api\/voice\/marks$/, async (req, res) => {
    logMarks((await readBody(req)) as Record<string, number>)
    json(res, 200, { ok: true })
  }],
  // ---- Siri / bouton Action : jeton personnel, un tour de parole complet avec le vrai weevboss.
  ['GET', /^\/api\/voice\/shortcut$/, (_req, res) => json(res, 200, { token: shortcutToken(), url: process.env.WEEVILS_SHORTCUT_URL ?? '' })],
  ['POST', /^\/api\/voice\/shortcut$/, (_req, res) => json(res, 200, { token: newShortcutToken(), url: process.env.WEEVILS_SHORTCUT_URL ?? '' })],
  ['POST', /^\/api\/voice\/turn$/, async (req, res) => json(res, 200, await voiceTurn(w, await readBody(req, 16 << 20)))],
  ['GET', /^\/api\/voice\/clip\/([\w-]+)\.mp3$/, (_req, res, _u, [id]) => {
    const mp3 = clip(id)
    if (!mp3) return json(res, 404, { error: tr(M).clipExpired })
    res.writeHead(200, { 'content-type': 'audio/mpeg', 'content-length': mp3.length, 'cache-control': 'no-store' })
    res.end(mp3)
  }],
  ['GET', /^\/api\/transcribe$/, (_req, res) => json(res, 200, { enabled: !!openaiKey() })],
  ['POST', /^\/api\/transcribe$/, async (req, res) => {
    const body = await readBody(req, 24 << 20)
    if (typeof body.data !== 'string' || !body.data) return json(res, 400, { error: tr(V).missingAudio })
    json(res, 200, { text: await transcribe(Buffer.from(body.data, 'base64'), String(body.type ?? 'audio/mp4'), body.lang) })
  }],
  ['POST', /^\/api\/sessions\/([^/]+)\/key$/, async (req, res, _u, [id]) => {
    const body = await readBody(req)
    await w.key(decodeURIComponent(id), String(body.key ?? ''))
    json(res, 200, { ok: true })
  }],
  ['POST', /^\/api\/sessions$/, async (req, res) => {
    const body = await readBody(req)
    // An older weevils command on a machine still takes « --help » for the job: never a session for it.
    if (trustedFrom(req, body, sourceAuthor) && flagOnly(String(body.text ?? ''))) return json(res, 400, { error: tr(M).flagOnly(String(body.text).trim().slice(0, 40)) })
    if (trustedFrom(req, body, sourceAuthor)) saysFor(String(body.text ?? ''), body.say)
    // Sent by the main machine (its tunnel, this machine's local token): the engines the person connected there.
    if (isLocal(req) && !jailedPeer(req.socket) && takeFromMain(body.connected, body.tool === 'codex' ? 'codex' : 'claude', ORCHESTRATOR)) w.bump()
    json(res, 200, await starts.request(req, body, sourceAuthor))
  }],
  // « weevils project new <name> » : the folder of a new project, with git (server/project-folder.ts).
  ['POST', /^\/api\/projects\/new$/, async (req, res) => {
    const name = String((await readBody(req)).name ?? '')
    try {
      const r = newProjectFolder(PROJECTS_DIR, name)
      json(res, 200, { dir: r.dir.startsWith(HOME + path.sep) ? '~' + r.dir.slice(HOME.length) : r.dir, existed: r.existed })
    } catch {
      json(res, 400, { error: tr(S).badProject(name.slice(0, 80)) })
    }
  }],
  ['GET', /^\/api\/boss$/, async (_req, res) => json(res, 200, w.bossStatus())],
  ['GET', /^\/api\/boss\/recall\/([^/]+)$/, async (_req, res, _u, [id]) => {
    const text = w.bossRecall(decodeURIComponent(id))
    json(res, text === null ? 404 : 200, text === null ? { error: tr(M).unknownRoute } : { text })
  }],
  ['POST', /^\/api\/main$/, async (req, res, u) => {
    const body = await readBody(req)
    door.guard(req, u.pathname, body)
    // A signed post (an agent, the weevils command) keeps its author, also when the outbox replays it.
    const { text, origin } = door.text(req, body)
    const from=trustedFrom(req,body,sourceAuthor),sourceThreadId=trustedSource(req,body,sourceAuthor)
    json(res,200,await w.sendMain(text,undefined,origin,{identity:{author:from?{role:'agent',id:from,...(sourceThreadId?{sourceThreadId}:{})}:{role:'user',id:'user'},
      allowedProviders:from?[process.env.WEEVILS_PROVIDER==='codex'?'codex':'claude']:['claude','codex'],...(body.origin?{requestOrigin:String(body.origin)}:{}),...(from&&typeof body.runId==='string'?{runId:body.runId}:{})}}))
  }],
  ['GET', /^\/api\/sessions\/([^/]+)\/model-controls$/, async (_req,res,_u,[id]) => json(res,200,await w.modelControls(decodeURIComponent(id)))],
  ['POST', /^\/api\/sessions\/([^/]+)\/model-controls$/, async (req,res,_u,[id]) => json(res,200,await w.modelControls(decodeURIComponent(id),await readBody(req)))],
  ['GET', /^\/api\/main\/model-controls$/, async (_req,res,u) => json(res,200,await w.modelControls('__main',undefined,u.searchParams.get('engine')??undefined))],
  ['POST', /^\/api\/main\/model-controls$/, async (req,res) => json(res,200,await w.modelControls('__main',await readBody(req)))],
  ['POST', /^\/api\/sessions\/([^/]+)\/command$/, async (req, res, _u, [id]) => {
    const body = await readBody(req)
    json(res, 200, await w.command(decodeURIComponent(id), String(body.command ?? '')))
  }],
  // The stop sign in weevboss's box: its turn under way stops (Escape, as in a session). Only the person stops it.
  ['POST', /^\/api\/main\/stop$/, async (req, res) => {
    if (!door.speaksForUser(req)) return json(res, 403, { error: tr(M).bossUserOnly })
    json(res, 200, { ok: true, ...await w.stopMain() })
  }],
  ['POST', /^\/api\/main\/command$/, async (req, res) => {
    const body = await readBody(req)
    json(res, 200, await w.commandMain(String(body.command ?? '')))
  }],
  ['GET', /^\/api\/attachments$/, async (_req, res, url) => {
    const raw = url.searchParams.get('path') ?? ''
    // A conversation on another machine: its photos are there, asked of it (server/attachments.ts relayAttachment).
    const at = photoSource(url.searchParams.get('session'), (id) => w.snapshot().sessions.find((s) => s.id === id), MACHINE.id,
      (id, machine) => [w.remoteFor(id), w.remotes.find((r) => r.id === machine || r.machineId() === machine)].find((r) => r?.online))
    if (at === null) { res.writeHead(404); res.end(); return }
    if (at !== 'here') return relayAttachment(res, raw, at)
    serveAttachment(res, raw, [INBOX_DIR, path.join(DATA_DIR, 'inbox'), captureLibrary.dir])
  }],
  // The app's camera (next/src/camera.tsx, server/captureLibrary.ts): the library, newest first, searchable.
  ['GET', /^\/api\/captures$/, (_req, res, url) => {
    const p = url.searchParams
    json(res, 200, { dir: captureLibrary.dir, captures: captureLibrary.list({ q: p.get('q') ?? undefined, group: p.get('group') ?? undefined, tag: p.get('tag') ?? undefined, limit: Number(p.get('limit')) || undefined }) })
  }],
  // One capture: kept in the library, then handed back with the message to send (its thumbnail and what it shows).
  // The app sends that message itself, through its usual door and outbox, to weevboss or the open session.
  ['POST', /^\/api\/captures$/, async (req, res) => {
    const body = await readBody(req, 24 << 20)
    let c
    try { c = captureLibrary.save(body) } catch { return json(res, 400, { error: tr(CapM).notImage }) }
    const to = typeof body.to === 'string' ? body.to : ''
    const session = to && to !== 'weevboss' ? w.snapshot().sessions.find((s) => s.id === to) : undefined
    const message = withFiles(String(body.text ?? ''), [{ path: c.file, image: true }]) + joinContext('', tr(CapM).note(c, captureLibrary.dir))
    // A session on another machine cannot open this file: the app sends the picture itself there (its attach route).
    json(res, 200, { id: c.id, file: c.file, message, note: tr(CapM).note(c, captureLibrary.dir), here: !session || session.machineId === MACHINE.id })
  }],
  ['POST', /^\/api\/main\/attach$/, async (req, res, u) => {
    const body = await readBody(req, ATTACH_BODY)
    door.guard(req, u.pathname, body)
    const { text, origin } = door.text(req, body)
    const files = Array.isArray(body.files) ? body.files.filter((f: any) => typeof f?.data === 'string').map((f: any) => ({ name: String(f.name ?? ''), type: String(f.type ?? ''), data: String(f.data) })) : []
    const from = trustedFrom(req, body, sourceAuthor)
    const sourceThreadId = trustedSource(req, body, sourceAuthor)
    json(res, 200, await w.attachMain(text, files, origin, from && origin === 'server'
      ? { author: { role: 'agent', id: from, ...(sourceThreadId ? { sourceThreadId } : {}) } } : undefined))
  }],
  ['POST', /^\/api\/import$/, (req, res) => receiveImport(req, res)],
  ['POST', /^\/api\/bring\/link$/, (_req, res) => json(res, 200, { code: bring.link() })],
  ['GET', /^\/api\/bring$/, async (_req, res) => json(res, 200, await bring.view())],
  ['POST', /^\/api\/bring$/, async (req, res) => {
    const body = await readBody(req)
    json(res, 200, bring.request(String(body.source ?? ''), String(body.key ?? '')))
  }],
  // Shared downloads (server/downloads.ts). This machine's own folder, for the main machine through the tunnel (its
  // token): never a jailed process, never a browser.
  ['GET', /^\/api\/downloads\/local$/, (req, res) => (isLocal(req) && !jailedPeer(req.socket) ? json(res, 200, downloadsLocal()) : json(res, 403, { error: tr(S).localOnly }))],
  ['GET', /^\/api\/downloads\/local\/file$/, (req, res, url) => (isLocal(req) && !jailedPeer(req.socket) ? sendDownload(url.searchParams.get('name') ?? '', res) : json(res, 403, { error: tr(S).localOnly }))],
  // « weevils run --on <machine> -- <command> » (server/run-on.ts): one command on any connected machine, no session.
  // /api/run/local is this machine's own half, for the main machine through the tunnel (its token); never a jailed
  // process, never a browser.
  // The pool (server/machine-pick.ts): the main machine asks this one to bring a repo it does not hold yet, so a new
  // session starts here rather than on a saturated machine (server/repo-clone.ts). Over the link only, never a jail.
  ['POST', /^\/api\/repos\/clone$/, async (req, res) => {
    if (!isLocal(req) || jailedPeer(req.socket)) return json(res, 403, { error: tr(S).localOnly })
    const b = await readBody(req).catch(() => ({}))
    try {
      json(res, 200, await cloneHere(String(b?.origin ?? ''), String(b?.repo ?? ''), { projectsDir: PROJECTS_DIR, roots: PROJECT_ROOTS }))
    } catch (e) {
      json(res, e instanceof CloneError ? e.status : 500, { error: (e as Error).message })
    }
  }],
  ['POST', /^\/api\/run\/local$/, async (req, res) => {
    if (!isLocal(req) || jailedPeer(req.socket)) return json(res, 403, { error: tr(S).localOnly })
    const b = await readBody(req).catch(() => ({}))
    if (!String(b?.cmd ?? '').trim()) return json(res, 400, { error: 'empty command' }) // i18n-ignore: machine-to-machine
    if (askPermissions()) return json(res, 403, { error: tr(CoreM).runAsks })
    json(res, 200, await runHere(String(b.cmd), path.join(DATA_DIR, 'run'), runWait(b.wait)))
  }],
  ['POST', /^\/api\/run$/, async (req, res) => {
    if (!isLocal(req) || jailedPeer(req.socket)) return json(res, 403, { error: tr(S).localOnly })
    const b = await readBody(req).catch(() => ({}))
    try {
      const r = await w.runOn(b?.machine ? String(b.machine) : undefined, String(b?.cmd ?? ''), runWait(b?.wait))
      json(res, 200, { ...r, text: runText(r, r.machine) })
    } catch (e) {
      json(res, e instanceof OutboxError ? e.status : 502, { error: (e as Error).message })
    }
  }],
  // `weevils downloads [machine]`, `weevils fetch <machine>:<name> [folder]`: the other machines' downloads, here.
  ['GET', /^\/api\/downloads$/, async (req, res, url) => {
    if (!isLocal(req) || jailedPeer(req.socket)) return json(res, 403, { error: tr(S).localOnly })
    json(res, 200, { text: await downloadsText(downloads, w.remotes, url.searchParams.get('machine') || undefined) })
  }],
  ['POST', /^\/api\/downloads\/fetch$/, async (req, res) => {
    if (!isLocal(req) || jailedPeer(req.socket)) return json(res, 403, { error: tr(S).localOnly })
    const b = await readBody(req).catch(() => ({}))
    const dest = typeof b?.dest === 'string' && path.isAbsolute(b.dest) ? b.dest : undefined
    const r = await fetchText(downloads, w.remotes, String(b?.spec ?? ''), dest)
    json(res, r.ok ? 200 : 409, r.ok ? { path: r.text } : { error: r.text })
  }],
  ['GET', /^\/api\/bring\/local$/, (_req, res) => json(res, 200, bring.local())],
  ['GET', /^\/api\/bring\/local\/file$/, (_req, res, url) => bring.sendLocal(url.searchParams.get('key') ?? '', res)],
  ['GET', /^\/api\/push$/, (_req, res) => json(res, 200, { enabled: w.push.enabled, publicKey: w.push.publicKey, devices: w.push.count })],
  ['POST', /^\/api\/push\/subscribe$/, async (req, res) => {
    w.push.subscribe((await readBody(req)) as any)
    json(res, 200, { ok: true, devices: w.push.count })
  }],
  ['POST', /^\/api\/push\/test$/, async (_req, res) => {
    await w.push.send({ title: 'weevboss', body: tr(P).testBody, url: '/', tag: 'test' })
    json(res, 200, { ok: true })
  }],
  ['GET', /^\/api\/conversations$/, (_req, res, url) =>
    json(res, 200, { conversations: w.conversationList({ projectId: url.searchParams.get('project') ?? undefined, q: url.searchParams.get('q') ?? undefined }) })],
  ['GET', /^\/api\/conversations\/([^/]+)$/, (_req, res, _u, [id]) => {
    const d = w.conversationDetail(decodeURIComponent(id))
    d ? json(res, 200, d) : json(res, 404, { error: tr(M).conversationNotFound })
  }],
  ['POST', /^\/api\/conversations\/([^/]+)\/classify$/, async (req, res, _u, [id]) => {
    const body = await readBody(req)
    w.classifyManually(decodeURIComponent(id), { projectId: body.projectId ? String(body.projectId) : undefined })
    json(res, 200, { ok: true })
  }],
  ['POST', /^\/api\/conversations\/([^/]+)\/continue$/, async (req, res, _u, [id]) => {
    const body = await readBody(req)
    json(res, 200, await w.continueConversation(decodeURIComponent(id), body.tool === 'codex' ? 'codex' : 'claude', String(body.text ?? '')))
  }],
  ['POST', /^\/api\/h24\/([^/]+)\/toggle$/, async (_req, res, _u, [id]) => {
    await w.toggleH24(decodeURIComponent(id))
    json(res, 200, { ok: true })
  }],
  ['GET', /^\/api\/repos$/, async (_req, res, url) => {
    const remote = w.remoteById(url.searchParams.get('machine') ?? undefined)
    json(res, 200, remote ? await remote.call('GET', '/api/repos') : { repos: w.allRepos(), mothers: w.motherRepos() })
  }],
  ['GET', /^\/api\/repos\/([^/]+)\/files$/, async (_req, res, url, [repo]) => {
    const remote = w.remoteById(url.searchParams.get('machine') ?? undefined)
    json(res, 200, remote ? await remote.call('GET', `/api/repos/${repo}/files`) : { files: await w.files(decodeURIComponent(repo)) })
  }],
  ...markdownFileRoutes(w, json, readBody),
  ...docsRoutes(w, json, readBody),
  ['GET', /^\/api\/repos\/([^/]+)\/grep$/, async (_req, res, url, [repo]) => json(res, 200, { hits: await grepRepo(w, decodeURIComponent(repo), url.searchParams.get('q') ?? '') })],
  // Vue d'un fichier : explique, où c'est utilisé, demande (haiku, avec le contexte de la page).
  ['POST', /^\/api\/explain$/, async (req, res) => json(res, 200, await explain(w, readExplain(await readBody(req))))],
  // Side talks (server/side-talks.ts): weevboss again, beside its main thread; with `session`, a read-only fork of that
  // session's agent beside its conversation (server/session-talks.ts). Only the person starts one or writes in it (or
  // the main machine, for a session of this one).
  ['POST', /^\/api\/side-talks$/, async (req, res) => {
    if (!door.speaksForUser(req) && !fromMainMachine(req)) return json(res, 403, { error: tr(M).bossUserOnly })
    const b = await readBody(req)
    const o = { quote: typeof b.quote === 'string' ? b.quote : undefined, where: typeof b.where === 'string' ? b.where : undefined, page: typeof b.page === 'string' ? b.page : undefined, ...(b.explain === true ? { explain: true } : {}) }
    if (typeof b.session === 'string' && b.session) {
      try { return json(res, 200, await w.sessionTalkNew(b.session, o)) } catch (e) { return json(res, 409, { error: (e as Error).message }) }
    }
    if (!w.sideTalks) return json(res, 409, { error: 'no side talks here' }) // i18n-ignore : the app shows none then
    json(res, 200, { id: w.sideTalks.create(o).id })
  }],
  ['POST', /^\/api\/side-talks\/([^/]+)\/(say|close|stop)$/, async (req, res, _u, [id, what]) => {
    if (!door.speaksForUser(req) && !fromMainMachine(req)) return json(res, 403, { error: tr(M).bossUserOnly })
    const b = await readBody(req, what === 'say' ? 48 << 20 : 1 << 20)
    const tid = decodeURIComponent(id)
    try {
      // Photos and files ride along the way they do to the main thread (saved in the inbox, their paths in the text).
      const files = what === 'say' && Array.isArray(b.files) ? b.files.filter((f: any) => typeof f?.data === 'string').map((f: any) => ({ name: String(f.name ?? ''), type: String(f.type ?? ''), data: String(f.data) })) : []
      // key: the device's id for the message, so a retry across a restart is kept once (server/side-talks.ts say).
      const key = what === 'say' && typeof b.key === 'string' && b.key ? b.key : undefined
      // devil: for the devil model (« obliterated »), where one is plugged in (server/devil.ts).
      await w.sideTalkAct(tid, what as 'say' | 'close' | 'stop', what === 'say' ? w.withInbox(String(b.text ?? ''), files) : '', key, what === 'say' && b.devil === true)
      json(res, 200, { ok: true })
    } catch (e) {
      json(res, 409, { error: (e as Error).message })
    }
  }],
  ['GET', /^\/api\/github\/repos$/, async (_req, res, url) => json(res, 200, { repos: await w.githubRepos(url.searchParams.has('fresh')) })],
  ['POST', /^\/api\/github\/repos$/, async (req, res) => {
    const body = await readBody(req)
    json(res, 200, await w.newRepo(String(body.name ?? '').trim(), String(body.description ?? '')))
  }],
  ['POST', /^\/api\/sessions\/([^/]+)\/archive$/, async (req, res, _u, [id]) => {
    const body = await readBody(req)
    json(res, 200, w.archive(decodeURIComponent(id), body.archived !== false))
  }],
  // What a finished session still asks, told from outside: settled, said in one plain sentence, or its own words again.
  ['POST', /^\/api\/sessions\/([^/]+)\/question$/, async (req, res, _u, [id]) => {
    const body = await readBody(req)
    const text = typeof body.text === 'string' ? body.text : ''
    if (!body.settled && !body.reset && !text.trim()) return json(res, 400, { error: 'settled, reset or text' }) // i18n-ignore: an agent's command gone wrong, never shown in the app
    json(res, 200, await w.question(decodeURIComponent(id), body.settled ? 'settled' : body.reset ? 'reset' : { text }))
  }],
  ['POST', /^\/api\/sessions\/([^/]+)\/close$/, async (_req, res, _u, [id]) => json(res, 200, await w.close(decodeURIComponent(id)))],
  // Session coupée en plein travail : la reprendre (--resume + message de reprise) ou la laisser.
  ['POST', /^\/api\/sessions\/([^/]+)\/resume$/, async (_req, res, _u, [id]) => json(res, 200, await w.resume(decodeURIComponent(id)))],
  ['POST', /^\/api\/sessions\/([^/]+)\/dismiss$/, async (_req, res, _u, [id]) => json(res, 200, await w.dismiss(decodeURIComponent(id)))],
  // Continue here: a conversation run in a terminal moves into a weevils pane, once its turn is over ({ cancel } drops it).
  ['POST', /^\/api\/sessions\/([^/]+)\/continue-here$/, async (req, res, _u, [id]) => {
    const body = await readBody(req)
    json(res, 200, await w.continueHere(decodeURIComponent(id), body?.cancel === true))
  }],
  // ---- Relais Codex pendant la limite de Claude (server/relay.ts) : réglage, plan demandé pour une session, décision sur un plan.
  ['POST', /^\/api\/relay$/, async (req, res) => {
    if (THREADS) return json(res, 404, { error: 'no relay' }) // i18n-ignore: the app never calls it with threads on
    const body = await readBody(req)
    relay.set({ mode: body.mode, switchAt: body.switchAt, tz: body.tz })
    // Les autres machines suivent le réglage (pas le fuseau : relayé seulement quand l'app parle, jamais en boucle).
    if (!isLocal(req) && (body.mode !== undefined || body.switchAt !== undefined)) for (const r of w.remotes) if (r.online) void r.call('POST', '/api/relay', { mode: body.mode, switchAt: body.switchAt }).catch(() => undefined)
    json(res, 200, { ok: true })
  }],
  ['POST', /^\/api\/sessions\/([^/]+)\/relay$/, async (_req, res, _u, [raw]) => {
    if (THREADS) return json(res, 404, { error: 'no relay' }) // i18n-ignore: the app never calls it with threads on
    const id = decodeURIComponent(raw)
    const remote = w.remoteFor(id)
    json(res, 200, remote ? await remote.call('POST', `/api/sessions/${encodeURIComponent(id)}/relay`, {}) : relay.request(id))
  }],
  ['POST', /^\/api\/relay\/plans\/([^/]+)$/, async (req, res, _u, [raw]) => {
    if (THREADS) return json(res, 404, { error: 'no relay' }) // i18n-ignore: the app never calls it with threads on
    const id = decodeURIComponent(raw)
    const body = await readBody(req)
    const call = { action: String(body.action ?? ''), text: typeof body.text === 'string' ? body.text : undefined }
    if (id === 'all') {
      // A successful reply means every participating machine accepted its decision.
      // Skip machines with no request; never disguise a real failure as success.
      const pending = (plans: ReturnType<typeof relay.view>['plans']) => plans.some((p) => !p.resolved && (p.state === 'ready' || p.state === 'failed' || p.state === 'preparing'))
      const decisions: Promise<unknown>[] = []
      if (pending(relay.view().plans)) decisions.push(relay.decide('all', call.action, call.text))
      if (!isLocal(req)) for (const r of w.remotes) if (r.online && pending(r.snap?.relay?.plans ?? [])) decisions.push(r.call('POST', '/api/relay/plans/all', call))
      if (!decisions.length) decisions.push(relay.decide('all', call.action, call.text))
      await Promise.all(decisions)
      return json(res, 200, { ok: true })
    }
    const remote = w.remoteFor(id)
    json(res, 200, remote ? await remote.call('POST', `/api/relay/plans/${encodeURIComponent(id)}`, call) : await relay.decide(id, call.action, call.text))
  }],
  // ---- Coin infrastructure : machines, système de fichiers complet, abonnements.
  ['GET', /^\/api\/infra\/brief$/, async (_req, res, url) => {
    const here = brief()
    if (url.searchParams.has('local')) return json(res, 200, { machines: [here] })
    const far = await Promise.all(
      w.remotes.map(async (r): Promise<MachineBrief> => {
        const id = r.snap?.machines[0]?.id ?? r.id
        const name = r.snap?.machines[0]?.name ?? r.id
        const off = { id, name, online: false, cpu: 0, mem: 0, level: 'ok' as const, weevboss: false }
        if (!r.online) return off
        try {
          const m = (await r.call<{ machines: MachineBrief[] }>('GET', '/api/infra/brief?local=1')).machines[0]
          return { ...m, id, name, online: true }
        } catch {
          // Un weevilsd plus ancien, sans /api/infra : en ligne, sans mesures.
          return { ...off, online: true }
        }
      }),
    )
    json(res, 200, { machines: [here, ...far] })
  }],
  ['GET', /^\/api\/infra\/facts$/, async (_req, res) => json(res, 200, await facts())],
  ['GET', /^\/api\/infra$/, async (_req, res, url) => {
    const remote = w.remoteById(url.searchParams.get('machine') ?? undefined)
    if (url.searchParams.has('local') || !remote) {
      const sessions = new Map(w.snapshot().sessions.map((s) => [s.id, s]))
      const d = await infraDetail((id) => sessions.get(id))
      if (url.searchParams.has('local')) return json(res, 200, d)
      return json(res, 200, { ...d, reach: await reachOf(d.facts, MACHINE.id) })
    }
    const d = await remote.call<InfraDetail>('GET', '/api/infra?local=1')
    json(res, 200, { ...d, reach: await reachOf(d.facts, d.id) })
  }],
  ['GET', /^\/api\/fs$/, async (_req, res, url) => {
    const remote = w.remoteById(url.searchParams.get('machine') ?? undefined)
    const p = url.searchParams.get('path') ?? '/'
    json(res, 200, remote ? await remote.call('GET', `/api/fs?path=${encodeURIComponent(p)}`) : listDir(p))
  }],
  ['GET', /^\/api\/fs\/file$/, async (_req, res, url) => {
    const remote = w.remoteById(url.searchParams.get('machine') ?? undefined)
    const p = url.searchParams.get('path') ?? ''
    json(res, 200, remote ? await remote.call('GET', `/api/fs/file?path=${encodeURIComponent(p)}`) : readAny(p))
  }],
  ['GET', /^\/api\/usage$/, async (_req, res) => json(res, 200, await quotas())],
  ['GET', /^\/api\/usage\/rate$/, async (_req, res, url) => {
    const r = tokenRate()
    if (url.searchParams.has('local')) return json(res, 200, r)
    // Les autres machines s'ajoutent tranche par tranche (alignées sur l'heure de fin).
    const far = await Promise.all(w.remotes.filter((x) => x.online).map((x) => x.call<TokenRate>('GET', '/api/usage/rate?local=1').catch(() => null)))
    for (const f of far) {
      if (!f || f.step !== r.step) continue
      if (f.available !== false) r.available = true
      const shift = Math.round((r.end - f.end) / r.step)
      f.buckets.forEach((v, i) => {
        const j = i - shift
        if (j >= 0 && j < r.buckets.length) r.buckets[j] += v
      })
    }
    json(res, 200, r)
  }],
  // Spend estimate (API-price dollars from the transcripts) matched with the real Claude quota: pace and forecast.
  ['GET', /^\/api\/usage\/spend$/, async (_req, res) => {
    const q = (await quotas()).claude
    const es = spendEntries()
    const first = summarize(es, q)
    const s = summarize(es, q, Date.now(), anchorFor(first.week.end) ?? undefined)
    logCalibration(s, es, q)
    json(res, 200, { ...s, week: { ...s.week, bySession: s.week.bySession.slice(0, 10) } })
  }],
  // The monthly money cap: only the person raises it, from the app (weevboss can never).
  ...(moneyCap ? ([
    ['GET', /^\/api\/money-cap$/, (_req, res) => json(res, 200, moneyCap.view())],
    ['POST', /^\/api\/money-cap$/, async (req, res) => {
      const usd = Number((await readBody(req))?.capUsd)
      if (!Number.isFinite(usd) || usd < 0 || usd > MAX_MONEY_CAP_USD) return json(res, 400, { error: 'money_cap' })
      if (!door.speaksForUser(req)) return json(res, 403, { error: tr(M).moneyCapAppOnly })
      const v = moneyCap.setCap(usd)
      w.bump()
      json(res, 200, v)
    }],
  ] as [string, RegExp, Handler][]) : []),
  ['GET', /^\/api\/usage\/today$/, async (_req, res, url) => {
    const sessions = new Map(w.snapshot().sessions.map((s) => [s.id, s]))
    const { rows, models } = usageToday((id) => sessions.get(id))
    if (url.searchParams.has('local')) return json(res, 200, { rows, models })
    const far = await Promise.all(w.remotes.filter((r) => r.online).map((r) => r.call<UsageToday>('GET', '/api/usage/today?local=1').catch(() => ({ rows: [] }) as UsageToday)))
    json(res, 200, {
      rows: [...rows, ...far.flatMap((d) => d.rows)].sort((a, b) => b.weight - a.weight),
      models: [...models, ...far.flatMap((d) => d.models ?? [])],
    })
  }],
  // L'optimiseur de coûts : ce qu'il mesure, et l'audit du jour à la demande (publié dans « pour toi »).
  ...(ORCHESTRATOR ? ([
    ['GET', /^\/api\/cost$/, (_req, res) => json(res, 200, { week: cost.week(), internal: ledger.days(7) })],
    ['POST', /^\/api\/cost\/audit$/, async (_req, res) => json(res, 200, await cost.audit())],
    ['POST', /^\/api\/cost\/run$/, async (_req, res) => json(res, 200, await cost.run())],
  ] as [string, RegExp, Handler][]) : []),
  ...tipRoutes(w, json, readBody, () => !!openaiKey()),
  ...hintRoutes(hints, json, readBody),
  // La mémoire vit sur la machine principale seulement (404 ailleurs, comme weevils memory le dit).
  ...(ORCHESTRATOR ? memoryRoutes(memory, json, readBody) : []),
  ...(threadsApp ? threadsRoutes(threadsApp, json, readBody, isLocal) : []),
  ...(moves ? moves.routes(json, readBody, isLocal) : []),
  // weevboss's requests, goals, work trace and knowledge (server/boss-ledger.ts), main machine only.
  ...(w.ledger ? ledgerRoutes(w.ledger, json, readBody, isLocal) : []),
  // What every session was asked, delivered and is stuck on over a window (server/boss-work.ts): `weevils work [hours]`.
  ['GET', /^\/api\/boss\/work$/, (_req, res, url) => {
    const hours = Math.min(24 * 7, Math.max(0.1, Number(url.searchParams.get('hours')) || 24))
    const text = w.workReport(Date.now() - hours * 3600_000)
    return text === null ? json(res, 404, {}) : json(res, 200, { text })
  }],
  // The live part of weevboss's next turn block as it would read it now (this machine's own callers only: to measure it).
  ['GET', /^\/api\/boss\/live$/, (req, res) => (jobsTrusted(req) && w.ledger ? json(res, 200, { text: w.bossLiveNow() }) : json(res, 404, {}))],
  // The weevil's questions were removed: an old open app only ever hears « nothing » (server/weevil.ts).
  ...weevilRoutes(json),
  // The automation page reads the timers and jobs here too (GET /api/auto/timer:…, job:…).
  ...optimizerRoutes(optimizers, json, readBody, { detail: (id) => w.h24Detail(id), run: (id, at) => w.h24Run(id, at) }),
  // Le flux « pour toi » vit sur la machine principale seulement.
  ...(foryou ? foryouRoutes(foryou, json, readBody, { person: (req) => door.speaksForUser(req) }) : []),
  // The talks (server/talks.ts): read, seen, told at an age by any signed-in device; a word or a wrap-up only from the
  // person (a test talk: any signed-in device).
  ...(talks ? talksRoutes(talks, json, readBody, { speaksForUser: (req) => door.speaksForUser(req), projects: talkProjects, from: (req, b) => trustedFrom(req, b) }) : []),
  // ---- Running sites to open in the app: this machine's (?local=1, for the main one), or every machine's with their
  // project and a fresh address (server/project-sites.ts).
  ['GET', /^\/api\/web\/sites$/, async (_req, res, url) => {
    const here = await sitesHere()
    if (url.searchParams.has('local')) return json(res, 200, { sites: here })
    const far = await Promise.all(w.remotes.filter((r) => r.online).map((r) => r.call<{ sites?: LocalSite[] }>('GET', '/api/web/sites?local=1', undefined, 6000).then((d) => d.sites ?? []).catch(() => [] as LocalSite[])))
    const sites = runningSites([...here, ...far.flat()], w.snapshot().projects, (s) => withMarker('/', siteProxy.marker({ machine: s.machine, port: s.port })))
    json(res, 200, { sites } satisfies RunningSites)
  }],
  // ---- Mes logiciels : détectés sur chaque machine, aperçu vivant, lancés d'un tap (server/softwares.ts).
  ...softwareRoutes(w, json, readBody),
  ['POST', /^\/api\/github\/pin$/, async (req, res) => {
    const body = await readBody(req)
    w.pinRepo(String(body.repo ?? ''), !!body.pinned)
    json(res, 200, { ok: true })
  }],
  // Your factory (server/your-factory.ts): machines, intelligence, projects, in weevils next's side bar. Main machine only.
  ...(ORCHESTRATOR ? factoryRoutes(factoryDeps(), json, readBody) : []),
]

/** The global choice, made in the app (Your factory, or the onboarding's link): this machine's config and Claude Code's
 *  warning (server/ask-follow.ts), then every other machine at once over its link. Main machine only. */
function chooseAgents(ask: boolean) {
  const r = followAsk(ask, { writeConfig, keepSkip: w.modes.anyAuto() })
  if (r.changed) {
    console.log(`[agents] permission prompts ${r.ask ? 'on' : 'off'}, chosen in the app`)
    w.bump()
  }
  if (!r.refused) for (const remote of w.remotes) void remote.followAsk(Date.now(), true)
  return r
}

/** What Your factory reads and changes, all of it weevils' own (server/your-factory.ts). */
function factoryDeps(): FactoryDeps {
  const farFacts = new Map<string, { at: number; v: MachineFacts | null }>()
  return {
    state: () => w.factory,
    change: (fn) => w.setFactory(fn),
    machines: () => w.snapshot().machines,
    away: () => hub.awayNow().map((a) => ({ name: a.name, n: a.n })),
    hereId: MACHINE.id,
    briefs: async () => {
      const here = brief()
      const far = await Promise.all(w.remotes.filter((r) => r.online).map((r) =>
        r.call<{ machines: MachineBrief[] }>('GET', '/api/infra/brief?local=1').then((d) => ({ ...d.machines[0], id: r.snap?.machines[0]?.id ?? r.id })).catch(() => null)))
      return [here, ...far.filter((b): b is MachineBrief => !!b)]
    },
    facts: async (id) => {
      if (id === MACHINE.id) return facts()
      const hit = farFacts.get(id)
      if (hit && Date.now() - hit.at < 3600_000) return hit.v
      const remote = w.remoteById(id)
      const v = remote ? await remote.call<MachineFacts>('GET', '/api/infra/facts').catch(() => null) : null
      farFacts.set(id, { at: Date.now(), v })
      return v
    },
    sessions: () => w.snapshot().sessions,
    stop: (id) => w.key(id, 'esc'),
    quotas: async () => ({ ...(await quotas()), claude: await claudeAccounts.quota() }),
    accounts: () => (accountsOn() ? claudeAccounts.view() : undefined),
    codex: codexReady,
    ready: (tool) => {
      if (!aiAllowed(tool)) return false
      const s = providerStatus(tool)
      return s.installed && s.logged
    },
    configFile: CONFIG_FILE,
    writeConfig,
    pin: (repo, pinned) => w.pinRepo(repo, pinned),
    pinned: () => w.pinnedRepos,
    rejoin: () => setup.rejoinLine(),
    join: () => setup.joinLine(),
    power: machinePower,
    startTalk: (machineId, name, kind, provider, text) =>
      w.create({ projectId: '', machineId, tool: preferredTool(), text: `${text.trim()}\n\n${talkContext(name, kind, provider)}`, title: name }),
  }
}

/** Comment les autres machines joignent celle-ci : leurs alias SSH qui pointent vers son IP, son reverse DNS ou son nom. */
async function reachOf(f: MachineFacts, id: string): Promise<Reach[]> {
  const names = new Set([f.ip, f.rdns, f.hostname, id].filter(Boolean).map((x) => x!.toLowerCase()))
  const others: [string, MachineFacts | null][] = [
    ...(id === MACHINE.id ? [] : [[MACHINE.name, await facts()] as [string, MachineFacts]]),
    ...(await Promise.all(
      w.remotes
        .filter((r) => r.online && (r.snap?.machines[0]?.id ?? r.id) !== id)
        .map(async (r) => [r.snap?.machines[0]?.name ?? r.id, await r.call<MachineFacts>('GET', '/api/infra/facts').catch(() => null)] as [string, MachineFacts | null]),
    )),
  ]
  return others.flatMap(([from, o]) => (o?.ssh ?? []).filter((t) => names.has(t.host.toLowerCase()) || names.has(t.alias.toLowerCase())).map((t) => ({ from, alias: t.alias, user: t.user })))
}

const PUBLIC = new Set(['/api/login', '/api/me'])

/** Envoi d'un export (zip ou JSON, jusqu'à 1 Go) : écrit tel quel sur disque, puis importé. */
async function receiveImport(req: http.IncomingMessage, res: http.ServerResponse) {
  const dir = path.join(DATA_DIR, 'uploads')
  fs.mkdirSync(dir, { recursive: true })
  const file = path.join(dir, `export-${Date.now()}`)
  const out = fs.createWriteStream(file)
  let size = 0
  await new Promise<void>((resolve, reject) => {
    req.on('data', (c: Buffer) => {
      size += c.length
      if (size > 1 << 30) {
        req.destroy()
        reject(new Error(tr(M).fileTooLarge))
      }
    })
    req.pipe(out)
    out.on('finish', resolve)
    req.on('error', reject)
  })
  try {
    json(res, 200, await w.importFile(file))
  } finally {
    fs.rmSync(file, { force: true })
  }
}

const outbox = new Outbox(path.join(DATA_DIR, 'outbox'), task => executeOutbox(task, routes))
outbox.start()
starts.start()

const server = http.createServer((req, res) => withLang(requestLang(req), async () => {
  const url = new URL(req.url ?? '/', 'http://local')
  try {
    if (lead) {
      // The members' own protocol, then: a core that does not lead passes the app to the leader (server/lead.ts).
      if (await leadRoute(lead, req, res, url, isLocal(req))) return
      if (fleet && lead.role === 'leader' && !lead.leading()) return json(res, 503, { error: 'lease_expired' })
      if (lead.role !== 'leader' && !isLocal(req)) {
        if (url.pathname.startsWith('/api/join')) return json(res, 503, { error: tr(M).joinOnHub })
        return lead.proxy(req, res, clientAddress(req))
      }
    }
    // A running site's request (its key in the address or its page's): the site's, before anything of weevils'.
    if (siteProxy.handle(req, res)) return
    // The connector's own addresses (/mcp…, /.well-known/oauth-…), with their own sign-in.
    if (connector && (await connector.handle(req, res, url))) return
    // The agents' address (/agent/v1…): an agent key only, never the app's cookie, never /api.
    if (await agentApi.handle(req, res, url)) return
    // A weevbook thread's link (the connector gives it): signed in, the thread to read; otherwise the app, to sign in.
    const threadLink = req.method === 'GET' || req.method === 'HEAD' ? THREAD_LINK_RE.exec(url.pathname) : null
    if (threadLink) {
      const html = authed(req) ? await threadPage(WEEVBOOK_DIR, threadLink[1]) : null
      if (!html) return serveStatic(req, res, new URL('/', 'http://local'))
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'self'" })
      return void res.end(req.method === 'HEAD' ? undefined : html)
    }
    // A page link: signed in, its keyed files; otherwise the app, which signs in and then opens it.
    const page = req.method === 'GET' || req.method === 'HEAD' ? pageLink(url.pathname) : undefined
    if (page) {
      // A page the app draws (a proposal): the app's own address, which opens it in place, signed in or once signed in.
      // Asked by its old kind too (a report republished as a proposal keeps its links).
      const known = authed(req) ? pages.get(page.slug) : undefined
      if (page.kind === 'proposal' || known?.kind === 'proposal') {
        res.writeHead(302, { location: `/${appPageHash(pagePath('proposal', page.slug))}`, 'cache-control': 'no-store' })
        return void res.end()
      }
      if (!authed(req) || !pages.get(page.slug)) return serveStatic(req, res, new URL('/', 'http://local'))
      res.writeHead(302, { location: `/api/page/${pages.key(page.slug)}/${page.slug}/`, 'cache-control': 'no-store' })
      return void res.end()
    }
    if (!url.pathname.startsWith('/api/')) return serveStatic(req, res, url)
    // A change asked by a browser comes from the app's own pages only (server/http.ts appWriteAllowed).
    if (!appWriteAllowed(req, PUBLIC_URL)) return json(res, 403, { error: tr(M).signInRequired })
    const keyed = PAGE_KEY_RE.exec(url.pathname)
    if (keyed && (req.method === 'GET' || req.method === 'HEAD')) return pages.serve(req, res, keyed[1], keyed[2], keyed[3])
    // A computer bringing its conversations: its one-time code is its key, not the access code (server/bring.ts).
    if (url.pathname.startsWith('/api/bring') && (url.pathname === '/api/bring.sh' || url.pathname.startsWith('/api/bring/pc/')) && (await bring.pcRoute(req, res, url.pathname))) return
    // Another computer joining from its line: the one-time code is its key (server/join.ts).
    if (ORCHESTRATOR && url.pathname.startsWith('/api/join') && (await joinRoute(req, res, url.pathname, {
      join, machine: MACHINE.id, lang: installationLang(), ask: askPermissions(), onJoined: machineJoined,
      onMember: (id, status) => setup.member(id, status), onFailed: machineJoinFailed, vault: joinVault,
      activate: () => fleet ? fleet.checkpoint() : activate(),
    }))) return
    const site = SITE_RE.exec(url.pathname)
    if (site && req.method === 'GET') return serveSite(res, site[1], site[2], site[3])
    // Le Raccourci Siri n'a pas de cookie : son jeton personnel n'ouvre que le tour de parole et le son qui va avec.
    const viaShortcut = /^\/api\/voice\/(turn|clip\/)/.test(url.pathname) && shortcutAuthed(req, url)
    if (!PUBLIC.has(url.pathname) && !viaShortcut && !authed(req)) {
      // From this machine without the local token (an old weevils command, or a program that does not read the user's
      // files): said plainly, with what to do.
      const problem = localTokenProblem(req)
      return json(res, 401, { error: problem === 'missing' ? tr(M).localTokenMissing : problem === 'wrong' ? tr(M).localTokenWrong : tr(M).signInRequired, ...(problem ? { code: `local_token_${problem}` } : {}) })
    }
    // An automation's jail calling on loopback: only its CLI profile's routes (server/jail-peer.ts).
    if (!hasDevice(req) && isLocal(req) && jailedPeer(req.socket) && !jailedAllowed(req.method, url.pathname)) return json(res, 403, { error: tr(M).signInRequired })
    if (!door.tapAllowed(req, req.method, url.pathname) || !door.voiceAllowed(req, url.pathname, viaShortcut)) return json(res, 403, { error: tr(M).bossUserOnly })
    if (req.method === 'GET' && url.pathname === '/api/outbox/capabilities') return json(res, 200, { enabled: true, version: 1 })
    const receipt = /^\/api\/outbox\/([a-zA-Z0-9_-]{16,120})$/.exec(url.pathname)
    if (req.method === 'GET' && receipt) {
      const found = outbox.get(receipt[1])
      return json(res, found ? 200 : 404, found ?? { error: tr(OM).missing })
    }
    if (req.method === 'POST' && outboxRoute(url.pathname) && req.headers['idempotency-key']) {
      const key = req.headers['idempotency-key']
      if (typeof key !== 'string') throw new OutboxError(400, tr(OM).invalid)
      const body = await readBody(req, /\/attach$/.test(url.pathname) ? ATTACH_BODY : 1 << 20)
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw new OutboxError(400, tr(OM).invalid)
      if (!/\/act$/.test(url.pathname) && !String(body.text ?? '').trim() && !(Array.isArray(body.files) && body.files.length)) throw new OutboxError(400, tr(OM).invalid)
      door.guard(req, url.pathname, body) // checked here, on the request itself: the replay is this machine's
      const from = trustedFrom(req, body, sourceAuthor)
      const source = trustedSource(req,body,sourceAuthor)
      const origin = requestOrigin(req, body, from)
      delete body.from
      delete body.sourceThread // Persist only source identity validated on the original request.
      delete body.origin
      delete body.forUser
      if (from) body.from = from
      if (source) body.sourceThread = source
      if (origin) body.origin = origin
      const session = /^\/api\/sessions\/([^/]+)\//.exec(url.pathname)
      const id = session ? decodeURIComponent(session[1]) : url.pathname.startsWith('/api/main') ? w.bossConversation() ?? undefined : undefined
      const directBoss = url.pathname === '/api/main' && !from && door.speaksForUser(req)
      const inlineUi=uiChoice({cookie:req.headers.cookie,nextBuilt:fs.existsSync(path.join(NEXT_DIST_DIR,'index.html')),fallback:process.env.WEEVILS_UI}).ui==='next'
      const inlineRoot = directBoss && inlineUi ? w.mainInlineRoot(String(body.text ?? ''),key,outbox.latestBossIntent()) : undefined
      const bossOwner = url.pathname === '/api/main' ? directBoss && inlineRoot ? w.mainDeliveryOwner(String(body.text ?? ''),key,outbox.inlineReservations(key)) : 'main' : url.pathname === '/api/main/attach' ? 'main' : undefined
      const lane = bossOwner === 'inline' ? `inline:${key}` : bossOwner === 'main' ? 'main' : id ?? url.pathname
      return json(res,202,outbox.accept(key,{url:url.pathname+url.search,body,lane,...(bossOwner?{bossOwner}:{}),...(directBoss?{directBoss:true}:{}),...(bossOwner==='inline'&&inlineRoot?{inlineRoot}:{}),locale:lang()},id))
    }
    for (const [method, re, handler] of routes) {
      const m = re.exec(url.pathname)
      if (m && req.method === method) return await handler(req, res, url, m.slice(1))
    }
    // A tool of this machine asking for what only the leader does (weevils post on a follower): the leader answers.
    if (lead && lead.role !== 'leader' && isLocal(req) && !jailedPeer(req.socket) && lead.leaderPeer()) return lead.proxy(req, res, clientAddress(req), true)
    json(res, 404, { error: tr(M).unknownRoute })
  } catch (e) {
    json(res, e instanceof OutboxError ? e.status : 400, { error: (e as Error).message })
  }
}))

// Live voice mode (server/live.ts): the phone's websocket, proxied to Gemini Live. The key stays here.
const live = liveUpgrade({
  key: geminiKey,
  enabled: () => ORCHESTRATOR,
  sendMain: (text) => w.sendMain(text, undefined, 'live'),
  waitMainReply: (since, ms) => w.waitMainReply(since, ms),
  recent: () => w.recentMain(8),
  user,
})
server.on('upgrade', (req, socket, head) => {
  // A running site's WebSocket (its key in the address, server/site-proxy.ts).
  if (siteProxy.upgrade(req, socket, head)) return
  const url = new URL(req.url ?? '/', 'http://local')
  if (fleet && ORCHESTRATOR && !lead?.leading()) return void socket.destroy()
  if (lead && lead.role !== 'leader' && !isLocal(req)) return lead.proxyUpgrade(req, socket, head, clientAddress(req))
  // Live voice speaks as the user: a signed-in browser only, never a script on this machine (2026-11-14: a test played
  // recorded questions into it). A test copy opens it with WEEVILS_ALLOW_LOCAL_VOICE=1.
  if (url.pathname !== '/api/live' || !door.liveAllowed(req, authed(req)) || !sameOrigin(req)) {
    socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
    return
  }
  live(req, socket, head, requestLang(req))
})

// Behind a reverse proxy (Caddy keeps an idle connection 2 minutes), Node's 5-second default closed it under the
// proxy's feet: the request it was reused for came back 502, and a 502 on /api/me shows the sign-in screen. Idle
// connections now outlive the proxy's, so the proxy is always the one that closes them.
server.keepAliveTimeout = 130_000
server.headersTimeout = 135_000
server.listen(PORT, HOST, () => console.log(`weevilsd → http://${HOST}:${PORT}`))
// A Mac goes to sleep on its own: kept awake while one of its agents works or waits for an answer and the Mac is
// plugged in, then left to sleep (WEEVILS_KEEP_AWAKE=0: never kept awake).
if (process.platform === 'darwin') {
  const awake = new Awake()
  const look = () => awake.update(w.snapshot().sessions.some((s) => !s.archived && (s.machineId ?? MACHINE.id) === MACHINE.id && (s.status === 'working' || s.status === 'needs_user')))
  setInterval(look, 30_000).unref()
  look()
}


// ---------------------------------------------------------------- « How weevils works » (server/pages.ts, docs/LINKS.md)
// An explainer, not a dashboard: the only live part is which pieces main touched in the last day, read from the
// git log of weevils' own checkout. Every install gets its own page at /p/report/how-weevils-works.
const SELF_DIR = path.resolve(import.meta.dirname, '..')
let touched: { at: number; changed: Record<string, number> } = { at: 0, changed: {} }
pages.live = {
  state: () => new Promise((resolve) => {
    if (Date.now() - touched.at < 60_000) return resolve({ changed: touched.changed })
    execFile('git', ['-C', SELF_DIR, 'log', '--since=1 day ago', '--no-merges', '--name-only', '--format=%x1e%ct'], { timeout: 5000, maxBuffer: 4 << 20 }, (err, out) => {
      const log = err ? [] : String(out).split('\x1e').filter((c) => c.trim()).map((c) => {
        const [ct, ...files] = c.split('\n').map((l) => l.trim()).filter(Boolean)
        return { at: Number(ct) * 1000, files }
      })
      touched = { at: Date.now(), changed: changedPieces(log) }
      resolve({ changed: touched.changed })
    })
  }),
}
try { pages.publishMachine() } catch (e) { console.error('[pages] machine', e) }

// Hooks Claude Code : port séparé, local uniquement. Une page web ouverte sur cette machine (Origin étrangère, DNS
// rebinding) ne peut pas y forger d'événements, ni un autre compte de la machine (server/jail-peer.ts sameUserPeer).
http
  .createServer(async (req, res) => {
    if (!browserSafe(req) || !sameUserPeer(req.socket)) return void res.writeHead(403).end()
    try {
      const body = await readBody(req, 256 << 10)
      w.hook(body, req.headers['x-pid'] as string | undefined)
      console.log(`[hook] ${body?.hook_event_name ?? '?'} ${String(body?.session_id ?? '').slice(0, 8)}`)
      res.writeHead(200).end('ok')
    } catch {
      res.writeHead(400).end()
    }
  })
  .listen(HOOK_PORT, '127.0.0.1', () => console.log(`hooks → http://127.0.0.1:${HOOK_PORT}`))

process.on('uncaughtException', (e) => console.error('[weevilsd]', e))
process.on('unhandledRejection', (e) => console.error('[weevilsd]', e))
