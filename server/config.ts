import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { servicePath } from './platform.ts'
import { acquire, sharedSetting } from './lead-boot.ts'
import { leadStart } from './lead-role.ts'

export const HOME = os.homedir()
export const CONFIG_DIR = path.join(HOME, '.config', 'weevils')
/** Le seul fichier de config de l'utilisateur, hors du repo (modèle : .env.example). NOM=valeur, une par ligne. */
export const CONFIG_FILE = process.env.WEEVILS_CONFIG ?? path.join(CONFIG_DIR, 'env')
try {
  for (const line of fs.readFileSync(CONFIG_FILE, 'utf8').split('\n')) {
    const m = /^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line)
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
} catch {
  /* pas de config : valeurs par défaut */
}
export const DATA_DIR = path.join(HOME, '.local', 'share', 'weevils')
/** Nom d'hôte réduit comme le fait install.sh (slug) : minuscules, [a-z0-9-], 20 caractères. */
export const hostSlug = (host: string) =>
  host.split('.')[0].toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/^-+|-+$/g, '').slice(0, 20) || 'main'

/**
 * Identifiant de cette machine : WEEVILS_MACHINE (install.sh l'écrit), sinon le nom d'hôte, retenu au premier lancement
 * (DATA_DIR/machine-id) pour rester stable.
 */
function machineId(): string {
  const env = process.env.WEEVILS_MACHINE?.trim()
  if (env) return env
  const file = path.join(DATA_DIR, 'machine-id')
  try {
    const saved = fs.readFileSync(file, 'utf8').trim()
    if (saved) return saved
  } catch {
    /* pas encore choisi */
  }
  const id = hostSlug(os.hostname())
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true })
    fs.writeFileSync(file, id + '\n')
  } catch {
    /* lecture seule : le nom d'hôte sera recalculé au prochain lancement */
  }
  return id
}
const machine = machineId()
export const MACHINE = {
  id: machine,
  name: process.env.WEEVILS_MACHINE_NAME || process.env.WEEVILS_MACHINE || machine,
}

export const VAULT_FLEET = process.env.WEEVILS_LEAD?.trim() === '1' && process.env.WEEVILS_LEAD_VAULT === '1'
export const fleetTicket = VAULT_FLEET ? acquire(DATA_DIR, machine) : null
if (fleetTicket) {
  // Drop vanished keys too. A revoked relay token from a previous term must not reconnect.
  for (const name of Object.keys(process.env)) if (sharedSetting.test(name)) delete process.env[name]
  for (const line of fs.readFileSync(CONFIG_FILE, 'utf8').split('\n')) {
    const m = /^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line)
    if (m && sharedSetting.test(m[1])) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
}
// The settings the fleet's leader shares (docs/project/core-everywhere.md): written when this machine became leader,
// they only fill what this machine's own file leaves unset.
try {
  for (const line of fs.readFileSync(path.join(CONFIG_DIR, 'fleet.env'), 'utf8').split('\n')) {
    const m = /^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line)
    if (m && !VAULT_FLEET && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
} catch {
  /* never led */
}
// A Mac: launchd starts a service with a bare PATH. tmux, claude, gh… are found (by us and by the agents we start)
// only once ~/.local/bin and Homebrew's folders are in it. Linux: untouched (an unset PATH must stay unset: an empty
// one finds nothing, where an unset one still finds /usr/bin).
if (process.platform === 'darwin') process.env.PATH = servicePath(process.env.PATH || '/usr/bin:/bin:/usr/sbin:/sbin')

/** Prénom de l'utilisateur, pour que les agents s'adressent à lui. Vide : user() (server/i18n.ts) dit « l'utilisateur » / « the user ». */
export const USER_NAME = process.env.WEEVILS_USER_NAME?.trim() ?? ''
/** Adresse publique de l'app (notifications push, QR de connexion). Live binding: a quick tunnel's new address
 *  (server/tunnel-link.ts) replaces it while weevilsd runs. */
export let PUBLIC_URL = process.env.WEEVILS_PUBLIC_URL?.trim() || ''
export function setPublicUrl(url: string) {
  PUBLIC_URL = url.trim()
}
/** Domaine où les serveurs de preview sont exposés en <nom>.<domaine> (navigateur intégré). */
export const EXPOSE_DOMAIN = process.env.WEEVILS_EXPOSE_DOMAIN?.trim() || ''
/** Dossier des sites Caddy, un <nom>.caddy par port exposé (reverse_proxy localhost:<port>) : avec EXPOSE_DOMAIN, la page
 * infra relie chaque port à https://<nom>.<domaine>. Vide : pas de lien. */
export const EXPOSE_SITES_DIR = process.env.WEEVILS_EXPOSE_SITES_DIR?.trim() || ''
export const PORT = Number(process.env.WEEVILS_PORT || 4179)
/** Adresse d'écoute de l'app : 127.0.0.1 (derrière Caddy ou un tunnel SSH) ; 0.0.0.0 pour l'ouvrir au réseau local en http. */
export const HOST = process.env.WEEVILS_HOST?.trim() || '127.0.0.1'
/** Hooks Claude Code : écoute locale uniquement, jamais exposée par Caddy. */
export const HOOK_PORT = Number(process.env.WEEVILS_HOOK_PORT || 4180)
/** Racines des projets de cette machine, séparées par « : » (ex. ~/projects:~/Documents/projects). */
export const PROJECT_ROOTS = (process.env.WEEVILS_PROJECTS || path.join(HOME, 'projects')).split(':').filter(Boolean)
export const PROJECTS_DIR = PROJECT_ROOTS[0]
export const CLAUDE_DIR = path.join(HOME, '.claude', 'projects')
export const CODEX_DIR = path.join(process.env.CODEX_HOME ?? path.join(HOME, '.codex'), 'sessions')
/**
 * The first start of this install (docs/onboarding.md « Consent »), written once in DATA_DIR/installed-at. An install
 * that already ran before that file existed (it has a state of its own: state.json, setup.json or tokens.json) gets 0:
 * nothing that « fresh » changes applies to it — it keeps the AI engines it had and its history as it showed it.
 * Computed when this module loads, before anything of this start writes those files. WEEVILS_INSTALLED_AT overrides it
 * (the tests: 0, an install of before; a test of a fresh install calls setInstalledAt).
 */
function firstStart(): number {
  const env = process.env.WEEVILS_INSTALLED_AT?.trim()
  if (env && /^\d+$/.test(env)) return Number(env)
  const file = path.join(DATA_DIR, 'installed-at')
  try {
    const n = Number(fs.readFileSync(file, 'utf8').trim())
    if (Number.isFinite(n) && n >= 0) return n
  } catch {
    /* first start, or an install of before */
  }
  const before = ['state.json', 'setup.json', 'tokens.json'].some((f) => fs.existsSync(path.join(DATA_DIR, f)))
  const at = before ? 0 : Date.now()
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true })
    fs.writeFileSync(file, `${at}\n`)
  } catch {
    /* read-only: computed again at the next start */
  }
  return at
}
let installed = firstStart()
/** When this install first started (ms), or 0 for an install from before the file existed. */
export const installedAt = (): number => installed
/** Tests only: pretend this install first started at `at` (0: an install of before). */
export function setInstalledAt(at: number): void { installed = at }
/** The pages of next's « pages » band, one folder each (server/page-band.ts): their conversations are the person's
 *  sessions, unlike everything else that runs under DATA_DIR (weevboss and its helpers). */
export const MADE_PAGES_DIR = path.join(DATA_DIR, 'made-pages')
/** A folder of weevils' own machinery (weevboss, its turns…): its sessions are never listed as the person's. */
export const internalCwd = (cwd: string) => cwd.startsWith(DATA_DIR) && !madePageCwd(cwd)
/** A page's conversation (MADE_PAGES_DIR): reopened from the band whenever its page is, so never too old to list. */
export const madePageCwd = (cwd: string) => cwd.startsWith(MADE_PAGES_DIR + path.sep)
/** Claude Code's folder for a page's transcripts (its cwd with every other character as « - »). */
export const madePageTranscript = (file: string) => path.basename(path.dirname(file)).startsWith(`${MADE_PAGES_DIR.replace(/[^a-zA-Z0-9]/g, '-')}-`)
/** Journaux des jobs longs (<nom>.log) : chacun s'affiche comme une activité 24/7 tant qu'il s'écrit. LOGS_DIR est celui
 * où weevils écrit (job de démo) ; sans WEEVILS_LOGS_DIR, le rail lit aussi ~/logs, où les agents lancent leurs jobs
 * (nohup … > ~/logs/<nom>.log). */
export const LOGS_DIR = process.env.WEEVILS_LOGS_DIR?.trim() || path.join(DATA_DIR, 'jobs')
export const LOGS_DIRS = process.env.WEEVILS_LOGS_DIR?.trim() ? [LOGS_DIR] : [path.join(HOME, 'logs'), LOGS_DIR]
/** Fichiers joints à weevboss (photos, PDF…), déposés en <date>-<nom>. Même dossier par défaut que ceux des sessions. */
export const INBOX_DIR = process.env.WEEVILS_INBOX_DIR?.trim() || path.join(DATA_DIR, 'inbox')
export const DIST_DIR = path.resolve(import.meta.dirname, '..', 'dist')
/** weevils next, the interface every install opens by default (next/, built beside the classic app's dist/). */
export const NEXT_DIST_DIR = path.resolve(import.meta.dirname, '..', 'next', 'dist')

/** WEEVILS_PRIVATE_DIRS: more folders of yours (colon-separated, relative to the home folder or absolute) that an
 *  automation's jail hides and the file explorer never serves, like weevils' own config (a notes app, a wallet…). */
export const privateDirs = (env: NodeJS.ProcessEnv = process.env, home: string = HOME): string[] =>
  (env.WEEVILS_PRIVATE_DIRS ?? '').split(':').map((p) => p.trim().replace(/^~(?=\/|$)/, home)).filter(Boolean).map((p) => (path.isAbsolute(p) ? path.normalize(p) : path.join(home, p)))

const realOr = (p: string) => {
  try {
    return fs.realpathSync(p)
  } catch {
    return path.resolve(p)
  }
}
/** dir is one of roots or inside one (symbolic links resolved). Where weevils answers an agent's « do you trust this
 *  folder? » for the person: their project roots (PROJECT_ROOTS) and weevils' own data folder (weevboss, automation
 *  workspaces). Anywhere else the person answers. */
export function insideRoots(dir: string | undefined, roots: readonly string[] = [...PROJECT_ROOTS, DATA_DIR]): boolean {
  if (!dir) return false
  const d = realOr(dir)
  return roots.some((r) => {
    const root = realOr(r)
    return d === root || d.startsWith(root.endsWith(path.sep) ? root : root + path.sep)
  })
}

/**
 * Threads (docs/spec, step 4): one conversation is one weevbook thread, whatever engines carried it; the dispatcher
 * places every turn, and the app shows no relay. Off unless WEEVILS_THREADS=1: then the app is exactly as before. It
 * implies the weevbook, and a hub (`here` on the machine that serves the app, `main` on another) when none is set.
 */
export const THREADS = process.env.WEEVILS_THREADS?.trim() === '1'
/** The weevbook (docs/spec, step 1): written in DATA_DIR/weevbook next to the app, in shadow. On by default since the
 *  vault (docs/spec/07-vault.md: every conversation kept from the install on); WEEVILS_WEEVBOOK=0 turns it off, unless
 *  WEEVILS_THREADS=1 needs it. It changes nothing the app shows or does. */
export const WEEVBOOK = process.env.WEEVILS_WEEVBOOK?.trim() !== '0' || THREADS
export const WEEVBOOK_DIR = path.join(DATA_DIR, 'weevbook')
/** The connector (docs/spec/05-connector.md, step 5): ChatGPT and Claude.ai send chats to the weevbook through /mcp,
 *  once the person allows them. Off unless WEEVILS_CONNECTOR=1: until then /mcp is the app's like any other path. */
export const CONNECTOR = process.env.WEEVILS_CONNECTOR?.trim() === '1'

/**
 * The weevbook's hub (docs/spec/03-sync-and-lease.md, step 2), read only when WEEVBOOK is on. Empty: no hub, nothing
 * leaves this machine. `here`: this machine keeps the hub, a bare repository in DATA_DIR/hub.git. `main`: the hub of
 * the main machine, over the SSH a secondary machine already uses for its tunnel (WEEVILS_MAIN_HOST of service.conf).
 * Anything else: a git URL or path, as `git push` takes it.
 */
export const WEEVBOOK_HUB_DIR = path.join(DATA_DIR, 'hub.git')
export function weevbookHub(value = process.env.WEEVILS_WEEVBOOK_HUB?.trim() ?? ''): { url: string; here: boolean } | null {
  if (!value || value === '0') return null
  if (value === 'here') return { url: WEEVBOOK_HUB_DIR, here: true }
  if (value === 'main') {
    let host = process.env.WEEVILS_MAIN_HOST?.trim() ?? ''
    if (!host) {
      try {
        host = /^WEEVILS_MAIN_HOST=['"]?([^'"\s]+)/m.exec(fs.readFileSync(path.join(CONFIG_DIR, 'service.conf'), 'utf8'))?.[1] ?? ''
      } catch {
        /* no service.conf: not a secondary machine */
      }
    }
    return host ? { url: `${host}:.local/share/weevils/hub.git`, here: false } : null
  }
  return { url: value, here: path.resolve(value) === WEEVBOOK_HUB_DIR }
}
/** The hub threads use when none is set: the machine that serves the app keeps it. */
const threadsHub = () => (!THREADS ? '' : (process.env.WEEVILS_ORCHESTRATOR || (process.env.WEEVILS_MACHINE ? '0' : '1')) === '1' ? 'here' : 'main')
export const WEEVBOOK_HUB = VAULT_FLEET ? null : weevbookHub(process.env.WEEVILS_WEEVBOOK_HUB?.trim() || threadsHub())

/**
 * The vault (docs/spec/07-vault.md): the weevbook's journals and attachments, encrypted, pushed to a git remote the
 * person owns, read only when WEEVBOOK is on. WEEVILS_VAULT: `0` off; a git URL or path: that remote; empty or `1`: the
 * remote `weevils weevbook vault setup` saved in CONFIG_DIR/vault.json (none: off).
 */
export const VAULT_KEY_FILE = path.join(CONFIG_DIR, 'vault.key')
export const VAULT_DEPLOY_KEY = path.join(CONFIG_DIR, 'vault-deploy')
export const VAULT_CONF = path.join(CONFIG_DIR, 'vault.json')
export const VAULT_STAGING = path.join(DATA_DIR, 'vault.git')
export function vaultRemote(value = process.env.WEEVILS_VAULT?.trim() ?? ''): string | null {
  if (value === '0') return null
  if (value && value !== '1') return value
  try {
    const remote = (JSON.parse(fs.readFileSync(VAULT_CONF, 'utf8')) as { remote?: unknown }).remote
    return typeof remote === 'string' && remote ? remote : null
  } catch {
    return null
  }
}

/**
 * The core runs on every machine of the fleet; one leads (docs/project/core-everywhere.md, WEEVILS_LEAD=1). Decided here,
 * before anything starts: the witness confirms a leader at each start (server/lead-role.ts).
 */
export const LEAD = leadStart({ dataDir: DATA_DIR, configDir: CONFIG_DIR, me: machine, vaultTerm: fleetTicket?.term })
/** L'orchestrateur (la bande du haut) tourne sur une seule machine : celle qui sert l'app (the leader, with WEEVILS_LEAD). */
export const ORCHESTRATOR = LEAD.on ? LEAD.role === 'leader' : (process.env.WEEVILS_ORCHESTRATOR || (process.env.WEEVILS_MACHINE ? '0' : '1')) === '1'
/** Autres weevilsd à fédérer : « pc=http://127.0.0.1:4192 ». With WEEVILS_LEAD, the leader federates every other member
 *  and a follower none. */
export const REMOTES = LEAD.on ? (LEAD.role === 'leader' ? LEAD.members : '') : process.env.WEEVILS_REMOTES
export const ORCH_DIR = path.join(DATA_DIR, 'orchestrateur')

/** Sessions plus anciennes : ignorées (on ne relit pas tout l'historique). */
export const RECENT_MS = 3 * 24 * 3600_000
/** Sans signe de vie depuis ce délai, une session sans processus connu est considérée terminée. */
export const STALE_MS = 30 * 60_000
/** Session weevils sans activité : terminée dans l'app après 30 min, processus fermé après 2 h (lui écrire la rouvre avec --resume). */
export const DONE_AFTER_MS = Number(process.env.WEEVILS_DONE_AFTER_MIN ?? 30) * 60_000
export const KILL_AFTER_MS = Number(process.env.WEEVILS_KILL_AFTER_MIN ?? 120) * 60_000

/** Voix gratuite (edge-tts) : voix de chaque langue et débit. */
export const TTS_VOICE = {
  fr: process.env.WEEVILS_TTS_VOICE_FR?.trim() || 'fr-FR-RemyMultilingualNeural',
  en: process.env.WEEVILS_TTS_VOICE_EN?.trim() || 'en-US-AndrewMultilingualNeural',
}
export const TTS_RATE = process.env.WEEVILS_TTS_RATE?.trim() || '+25%'

/**
 * Page infra : 1 = cherche l'hébergeur de la machine (ipinfo.io) et ses offres (recherche web claude, une fois par
 * semaine) ; facts = faits locaux seulement, aucun appel sortant ; 0 = rien.
 */
export const DISCOVER: '0' | 'facts' | '1' = (() => {
  const v = process.env.WEEVILS_DISCOVER?.trim()
  return v === '0' || v === '1' ? v : 'facts'
})()
