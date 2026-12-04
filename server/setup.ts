// Accueil et branchements : weevboss accueille les nouveaux venus dans son fil, comme un collègue, et propose chaque
// brique (téléphone, machine, Claude Code, Codex, GitHub, voix, diable, e-mail, Siri, quota, sécurité) au moment où elle
// sert. Tout part de l'état réel, détecté ici : jamais une liste figée.
//
// - detect() : l'état de chaque brique (machine : type, OS, CPU, RAM, toujours allumée ou non ; outils installés,
//   connexions, clés présentes…). « weevils setup » l'imprime pour weevboss.
// - Les messages que weevilsd écrit au nom de weevboss (accueil, réponse à une puce, confirmation d'un branchement)
//   vivent dans DATA_DIR/setup.json et se mêlent à son fil, comme ceux du devil mode. Ils arrivent aussi chez weevboss :
//   le prochain message qu'on lui envoie porte un bloc ⟦weevils …⟧ (jamais affiché) qui les résume.
// - apply() reçoit les réponses d'un parcours (champ du bas, src/ui/setup.tsx), vérifie pour de vrai (le modèle répond,
//   GitHub accepte le jeton, Gmail accepte le mot de passe…), écrit ~/.config/weevils/env et répond dans le fil.
//   Les secrets ne passent ni par le modèle ni par les journaux : le fil n'en montre que les 4 derniers caractères.
// - Jamais de commande à taper pour l'utilisateur. Ce qui s'installe dans son dossier, weevilsd l'installe lui-même
//   (Claude Code, gh, la voix gratuite, Codex) ; Claude Code et Codex se connectent par un lien (et un code collé en
//   bas pour Claude) ; un VPS se branche avec son adresse et son mot de passe (weevilsd y pose sa clé SSH). Ce qui
//   demande un vrai travail (domaine, Tailscale, installer weevils sur la nouvelle machine) part chez weevboss :
//   une phrase visible dans son fil, la marche à suivre exacte dans le bloc ⟦weevils …⟧ qui l'accompagne.

import { execFile, spawn, type ChildProcess } from 'node:child_process'
import dns from 'node:dns/promises'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import type { Message, Tool, Win } from '../shared/api.ts'
import { preferredTool, providerStatus, providerReady, codexLogged } from './provider.ts'
import type { MachineFacts } from '../shared/infra.ts'
import { CONTEXT_BLOCK, FIELDS, isSecretName, type Brick, type Device, type KeyAsk } from '../shared/setup.ts'
import { keySource } from '../shared/key-sources.ts'
import { checkKey, findKey, type FoundKey } from './key-sources.ts'
import { BOSS, resetAuthors, authors } from './authors.ts'
import { CLAUDE_DIR, CODEX_DIR, CONFIG_FILE, DATA_DIR, HOME, HOST, MACHINE, PORT, PUBLIC_URL, USER_NAME, VAULT_KEY_FILE, vaultRemote } from './config.ts'
import { claudeLoggedIn, claudeLoginSig, claudeRefused, refreshClaudeStatus } from './claude-credentials.ts'
import { confirmClaude, type Confirmation } from './claude-confirm.ts'
import * as claudeLogin from './claude-login.ts'
import { fresh as freshLogins, MACHINE_ID, NO_ANSWER, waitingFor, type CodeAnswer, type Here, type LoginAnswer, type Waiting } from './machine-claude.ts'
import { accounts } from './claude-accounts.ts'
import AccountsM from './i18n/claude-accounts.ts'
import { servicePath, which as whichIn } from './platform.ts'
import { askPermissions } from './agent-launch.ts'
import { devilConfig } from './devil.ts'
import { facts, macFacts } from './discover.ts'
import { cartesia, edgeTts } from './fast.ts'
import { lang, tr } from './i18n.ts'
import M from './i18n/setup.ts'
import { Imap } from './imap.ts'
import { mailBridgeOn, mailConfig } from './mailbridge.ts'
import type { Memory } from './memory.ts'
import { quotas } from './usage.ts'
import type { Join } from './join.ts'
import { isTunnelUrl } from './tunnel-link.ts'
import { backfillMarker } from './weevbook/backfill.ts'
import { giveConsent, readConsent, type Consent } from './weevbook/consent.ts'
import { scanLocal } from './bring.ts'
import type { BringItem } from '../shared/bring.ts'
import { syncProgress } from './sync-progress.ts'
import { GUEST_TURNS, guestAnswer, guestDir } from './guest-brain.ts'
import { recoveryCode, readKey } from './weevbook/vault.ts'
import { vaultMain } from './weevbook/vault-cli.ts'
import { githubRepo } from './weevbook/vault.ts'
import { VAULT_REPO, withoutVault } from './weevbook/vault-github.ts'
import { discoveryHint, isTry, mayOffer, nextStep, PASS, passOver, stepDone, STEPS, tryBrief, WANTS, type JourneyFacts, type Step, type Want } from './journey.ts'
import { conversationStats, monthName, repoCounts, repoHealth, sinceChoice, tidyBrief, type ConversationStats, type RepoHealth } from './welcome-pass.ts'
import J from './i18n/journey.ts'
import { openaiKey } from './transcribe.ts'
import { maskPasteCode, pasteLines } from '../shared/paste-line.ts'
import { dayKey } from './user-time.ts'

const FILE = path.join(DATA_DIR, 'setup.json')
const LAB_ON = !!process.env.WEEVILS_LAB_DIR?.trim()
const LAB_STEP = path.join(DATA_DIR, 'lab-step.json')
type LabStep = { kind: 'welcome'; device: Device } | { kind: 'say'; text: string } | { kind: 'do'; action: string; device?: Device }
/** En deçà, un message automatique identique n'est pas reposté (voir Setup.add). */
const REPEAT_MS = 30 * 60_000
/** The public registry, named so a project's own .npmrc never sends the sign-in elsewhere. */
const NPM_REGISTRY = 'https://registry.npmjs.org/'
/** The first days: weevboss's turns get firstRunBrief, for three days or 40 messages. */
const FIRST_RUN_MS = 3 * 86_400_000
const FIRST_RUN_TURNS = 40
/** Le clone de weevils qui tourne (install.sh, changer l'interface en direct). */
const CLONE = path.resolve(import.meta.dirname, '..')

export type Kind = 'vps' | 'server' | 'container' | 'vm' | 'laptop' | 'desktop' | 'wsl'

export interface MachineInfo {
  kind: Kind
  mac: boolean
  os: string
  cpus: number
  ramGb: number
  uptimeDays: number
  /** Allumée en continu : oui (serveur), non (portable), null (on ne sait pas). */
  alwaysOn: boolean | null
  provider?: string
  host: string
  user: string
  /** Comment l'atteindre en SSH depuis un ordinateur : user@ip ou user@nom. */
  sshTarget: string
  /** Agents qui tiennent à la fois, à la louche (≈ 1 Go chacun, 1,5 Go gardés pour le reste ; 4 Go sur un Mac). */
  agents: number
  /** Les autres machines branchées (en ligne). */
  others: string[]
  /** Une des autres machines reste allumée (VPS, serveur). */
  othersAlwaysOn: boolean
}

export interface SetupState {
  machine: MachineInfo
  reach: 'public' | 'lan' | 'local'
  url: string
  https: boolean
  port: number
  clone: string
  claude: { installed: boolean; logged: boolean }
  codex: { installed: boolean; logged: boolean }
  github: { installed: boolean; logged: boolean; login?: string }
  voice: { spoken: 'cartesia' | 'edge' | null; openai: boolean; https: boolean }
  devil: { plugged: boolean; model?: string }
  /** pending : auteurs déclarés sans adresse e-mail (ils ne peuvent pas encore écrire). */
  mail: { on: boolean; address?: string; authors: number; pending: string[] }
  phone: { devices: number; push: number }
  shortcut: boolean
  security: { safe: boolean; https: boolean; exposedHttp: boolean }
  quota: string[]
  pkg: 'apt' | 'dnf' | 'pacman' | 'brew' | null
  sudo: 'yes' | 'password' | 'no'
  tools: { git: boolean; tmux: boolean; curl: boolean; python3: boolean; qrencode: boolean; pipx: boolean; uv: boolean; node: number }
  projects: number
  /** A few project names, for the hello. */
  projectNames: string[]
  /** The connector (ChatGPT, Claude.ai) answers on /mcp. */
  connector: boolean
  /** The vault (docs/spec/07-vault.md): every conversation kept, encrypted, on the person's own GitHub. `found`: one
   * exists on their GitHub and this machine has no key for it (a new install: the recovery code opens it). `imported`:
   * this machine's own history is in its weevbook. `without`: machines plugged in that do not keep theirs there.
   * `said`: what weevboss marked as said in its chat (code, history, summary, export). */
  vault: { state: 'on' | 'found' | 'none'; repo?: string; imported: boolean; without: string[]; said: string[]; kept?: Consent['mode'] | null }
}

export interface SetupDeps {
  bump: () => void
  /** Machines du fil (la première est celle-ci) et nombre de projets. */
  feed: () => { machines: { id: string; name: string; online?: boolean; claude?: { installed: boolean; logged: boolean } }[]; projects: number; names?: string[] }
  /** Faits des autres machines (fédération), pour savoir si l'une reste allumée. */
  remoteFacts: () => Promise<MachineFacts[]>
  devices: () => number
  push: () => number
  shortcut: () => boolean
  /** Ids des bulles et gestes déjà vus (hints.json). */
  seen: () => string[]
  /** Le fil de weevboss a déjà servi (installation existante) : pas d'accueil. */
  hasHistory: () => boolean
  /** Le pont e-mail vient d'être configuré : le lancer. */
  startMail: () => void
  /** Confie un travail à weevboss : « text » s'affiche dans son fil comme venant de l'utilisateur, « brief » (la marche
   * à suivre exacte) l'accompagne dans le bloc ⟦weevils …⟧, jamais affiché. */
  handoff: (text: string, brief: string) => Promise<unknown>
  /** The person has seen weevils work: a request of theirs is done, or weevboss answered one for real (the server offer
   *  waits for it; absent: never). */
  worked?: () => boolean
  /** Ce que weevils retient de l'utilisateur (server/memory.ts) : null sur une machine secondaire. */
  memory?: () => Memory | null
  /** La conversation de weevboss où ira le prochain message (id de sa session Claude), null quand ce message en ouvrira
   * une nouvelle : une nouvelle conversation reçoit le résumé de la mémoire. */
  bossId?: () => string | null
  /** Agents ask before acting: a job that needs a terminal goes to a session (which asks the user in the app), since
   * weevboss's own turns cannot run it. */
  delegate?: (text: string, brief: string) => Promise<unknown>
  /** Turns the connector on now (WEEVILS_CONNECTOR=1 is written too, for the next start). */
  connectorOn?: () => void
  /** The one-time codes of another computer's line (server/join.ts). */
  join?: Join
  /** sshd answers here (tests replace the probe). */
  sshd?: () => Promise<boolean>
  /** weevboss's whole thread (its model's replies too): when the last message came, and whether it is at work. The
   * journey offers its next step only once it has been quiet for a while (server/journey.ts mayOffer). */
  thread?: () => { lastAt: number; working: boolean; lastUserAt?: number }
  /** « Ask me first » (the first run's link, /#do=ask): every machine's agents ask before acting from now on, as Your
   *  factory's choice does. False when this machine cannot work without asking anyway (root). Main machine only. */
  askFirst?: () => boolean
  /** The first real turn of Claude Code with the login it holds (server/claude-confirm.ts); tests replace it. */
  confirmClaude?: () => Promise<Confirmation>
  /** How long the hello waits for that first turn before saying it is checking (20 s; the tests shorten it). */
  helloWait?: number
  /** This machine's projects, each its main folder (the welcome's step 3: on GitHub, work saved). */
  repos?: () => { name: string; dir: string }[]
  /** The tests: the conversations counted without the disk. */
  convStats?: () => Promise<ConversationStats>
  /** The person's answer to step 2, written and read (weevbook/consent.ts); the tests keep it in memory. */
  consent?: (choice: Pick<Consent, 'mode' | 'since' | 'picked'>) => Consent
  consented?: () => Consent | null
  /** The conversations of this machine the person can pick from (bring.ts scanLocal); tests replace it. */
  convList?: () => (BringItem & { file: string })[]
  /** One call to another machine of yours, through its tunnel with its local token (Claude's sign-in there). */
  machineCall?: <T>(id: string, path: string, body: unknown, timeout: number) => Promise<T>
  /** Asks a provider whether it accepts a key (server/key-sources.ts; tests replace it). */
  checkKey?: typeof checkKey
}

interface Persisted {
  log: Message[]
  device?: Device
  /** Quand chaque brique, astuce ou geste a été proposé par weevboss (ou weevilsd en son nom). */
  marks: Record<string, number>
  /** Jusqu'où weevboss (le modèle) a reçu les messages écrits en son nom. */
  bossSeenAt: number
  welcomed?: boolean
  claudeLogged?: boolean
  /** A Codex device sign-in shown and not finished yet: confirmed by watch() even after a restart of weevilsd. */
  codexWaiting?: boolean
  githubLogged?: boolean
  /** Un travail pour weevboss qui attend que Claude Code soit connecté (un VPS branché avant la connexion). */
  pending?: { text: string; brief: string }
  /** La mémoire telle que weevboss l'a reçue en dernier (signature) et dans quelle conversation. */
  memorySeen?: { sig: string; boss: string | null }
  /** The first days: weevboss's turns get what weevils detected and how onboarding goes (firstRunBrief). */
  firstRun?: { at: number; turns: number }
  /** Answers given on the lent sign-in before the person's own Claude (server/guest-brain.ts). */
  guestTurns?: number
  /** Another computer's line was given (then its key came in: id): said once it shows up online. */
  joining?: { at: number; id?: string }
  /** The user's messages that were a sign-in code: never passed on to the model. */
  hidden?: string[]
  /** The onboarding journey (server/journey.ts): devices signed in at the hello, when weevils offered a step by itself,
   * the step offered last (passed by or not), how many were passed by in a row, the turns of a day that carried a
   * discovery for weevboss. */
  journey?: { devices0: number; offers: number[]; pending?: Step; ignored: number; hinted?: { day: string; n: number } }
  /** Claude's sign-in started on another machine from here, by machine: the code pasted next goes there (server/machine-claude.ts). */
  remoteLogins?: Waiting
}

// ---------------------------------------------------------------- détection

const read = (f: string) => {
  try {
    return fs.readFileSync(f, 'utf8')
  } catch {
    return ''
  }
}
/** L'environnement des installations et des connexions : ~/.local/bin d'abord, là où elles posent leurs outils sans
 * sudo. Sur un Mac, les dossiers de Homebrew en plus (launchd n'en donne aucun à un service). */
export function shellEnv(platform: NodeJS.Platform = process.platform, env: NodeJS.ProcessEnv = process.env, home = HOME): NodeJS.ProcessEnv {
  const PATH = [path.join(home, '.local', 'bin'), path.join(home, '.npm-global', 'bin'), env.PATH ?? ''].join(path.delimiter)
  return { ...env, PATH: servicePath(PATH, platform, home) }
}
/** Pour une commande d'installation : en plus, sur un Mac, brew ne pose jamais de question et ne donne pas de conseils. */
export const installEnv = (platform: NodeJS.Platform = process.platform, env: NodeJS.ProcessEnv = process.env, home = HOME): NodeJS.ProcessEnv =>
  platform === 'darwin' ? { ...shellEnv(platform, env, home), NONINTERACTIVE: '1', HOMEBREW_NO_ENV_HINTS: '1' } : shellEnv(platform, env, home)
const ANSI = /\x1b\[[0-9;?]*[a-zA-Z]|\x1b\][^\x07]*\x07/g
/** La dernière ligne utile d'une sortie (la raison d'un échec, en clair). */
const lastLine = (out: string) => out.replace(ANSI, '').split('\n').map((l) => l.trim()).filter(Boolean).pop()?.slice(0, 140) ?? ''
const sh = (cmd: string, timeout = 600_000) =>
  new Promise<{ ok: boolean; out: string }>((resolve) =>
    execFile('bash', ['-c', cmd], { timeout, env: installEnv(), maxBuffer: 8 << 20 }, (err, out, errOut) => resolve({ ok: !err, out: `${String(out ?? '')}\n${String(errOut ?? '')}`.trim() })),
  )
const run = (cmd: string, args: string[], timeout = 6000, env?: NodeJS.ProcessEnv) =>
  new Promise<{ ok: boolean; out: string }>((resolve) =>
    execFile(cmd, args, { timeout, env: env ?? process.env }, (err, out) => resolve({ ok: !err, out: String(out ?? '').trim() })),
  )

/** Une commande installée : dans le PATH, ou là où les installateurs la posent (server/platform.ts). */
export const which = (cmd: string): string | null => whichIn(cmd, process.platform, HOME)

/** Claude Code connecté : les identifiants de /login, une clé dans l'environnement, ou sur un Mac le trousseau (server/claude-credentials.ts). */
export const claudeLogged = (): boolean => claudeLoggedIn()

/** Claude Code on this machine, as the snapshot carries it to the main machine (Machine.claude). */
export const claudeHere = (): { installed: boolean; logged: boolean } => ({ installed: !!which('claude'), logged: claudeLogged() })

/** The log without its sign-in prompts for a provider that is signed in now (pure, tested). */
export function staleSignIns<T extends { role: string; text: string }>(log: T[], logged: { claude: boolean; codex: boolean }): T[] {
  return log.filter((m) => !(m.role === 'assistant' && ((logged.claude && m.text.includes('[[setup:claude]]')) || (logged.codex && m.text.includes('[[setup:codex]]')))))
}

let ghCache: { at: number; v: { installed: boolean; logged: boolean; login?: string } } | null = null
async function github(force = false) {
  if (!force && ghCache && Date.now() - ghCache.at < 60_000) return ghCache.v
  const gh = which('gh')
  let v: { installed: boolean; logged: boolean; login?: string } = { installed: !!gh, logged: false }
  if (gh) {
    const r = await run(gh, ['api', 'user', '-q', '.login'], 8000)
    v = { installed: true, logged: r.ok && !!r.out, login: r.ok ? r.out : undefined }
  }
  ghCache = { at: Date.now(), v }
  return v
}

/** The vault of this install: set up here, found on the person's GitHub without its key here, or none. */
let vaultSeen: { at: number; login: string; there: boolean } | null = null
async function vault(gh: { logged: boolean; login?: string }, said: string[]): Promise<SetupState['vault']> {
  const rest = { imported: fs.existsSync(backfillMarker(DATA_DIR)), without: withoutVault(path.join(DATA_DIR, 'vault-machines.json')).map((m) => m.machine), said, kept: readConsent(DATA_DIR)?.mode ?? null }
  const remote = vaultRemote()
  if (remote && fs.existsSync(VAULT_KEY_FILE)) return { state: 'on', repo: githubRepo(remote) ?? remote, ...rest }
  const bin = which('gh')
  if (!gh.logged || !gh.login || !bin) return { state: 'none', ...rest }
  // Asked of GitHub at most every ten minutes while there is none (a vault found stays found).
  if (!vaultSeen || vaultSeen.login !== gh.login || (!vaultSeen.there && Date.now() - vaultSeen.at > 10 * 60_000)) {
    const r = await run(bin, ['api', `repos/${gh.login}/${VAULT_REPO}`, '-q', '.name'], 8000)
    vaultSeen = { at: Date.now(), login: gh.login, there: r.ok && !!r.out }
  }
  return vaultSeen.there ? { state: 'found', repo: `${gh.login}/${VAULT_REPO}`, ...rest } : { state: 'none', ...rest }
}

function osName(): string {
  // (Sur un Mac, machine() préfère « macOS 15.1 », lu par discover.ts.)
  if (process.platform === 'darwin') return 'macOS'
  const pretty = /^PRETTY_NAME="?([^"\n]+)"?/m.exec(read('/etc/os-release'))?.[1]
  return pretty?.replace(/\s+LTS$/, '') || os.type()
}

/** Sur un Mac aussi : un compte administrateur donne « password », un compte standard « no ». Rien de ce que fait le
 * parcours n'y demande les droits administrateur (Homebrew, l'app Tailscale, un agent launchd). */
export async function sudo(uid = process.getuid?.(), has: (cmd: string) => boolean = (c) => !!which(c), exec: typeof run = run): Promise<SetupState['sudo']> {
  if (uid === 0) return 'yes'
  if (!has('sudo')) return 'no'
  if ((await exec('sudo', ['-n', 'true'], 3000)).ok) return 'yes'
  return /\b(sudo|wheel|admin)\b/.test((await exec('id', ['-nG'], 3000)).out) ? 'password' : 'no'
}

/** Le gestionnaire de paquets. Sur un Mac : Homebrew s'il est là (install.sh l'installe), sinon aucun. */
export function pkgManager(platform: NodeJS.Platform = process.platform, has: (cmd: string) => boolean = (c) => !!which(c)): SetupState['pkg'] {
  if (platform === 'darwin') return has('brew') ? 'brew' : null
  if (has('apt-get')) return 'apt'
  if (has('dnf')) return 'dnf'
  if (has('pacman')) return 'pacman'
  return null
}

const SERVER_VIRT = /^(kvm|qemu|vmware|xen|microsoft|amazon|google|oracle|bochs|parallels|bhyve|powervm|zvm|acrn|uml|apple|sre)$/
const CONTAINER_VIRT = /^(docker|podman|lxc|lxc-libvirt|systemd-nspawn|rkt|openvz|container-other|wsl)$/

/** Le type de machine, à partir de ce qui a été détecté. Un Mac est un portable s'il a une batterie (« laptop » vient
 * alors de `pmset -g batt`, server/discover.ts), sinon un fixe : sa virtualisation ne compte pas. */
export function machineKind(o: { wsl: boolean; mac: boolean; virt: string; laptop: boolean; publicIp: boolean; provider: boolean }): Kind {
  if (o.wsl) return 'wsl'
  if (o.mac) return o.laptop ? 'laptop' : 'desktop'
  if (CONTAINER_VIRT.test(o.virt)) return 'container'
  if (SERVER_VIRT.test(o.virt)) return o.publicIp || o.provider ? 'vps' : 'vm'
  if (o.laptop) return 'laptop'
  return o.publicIp ? 'server' : 'desktop'
}

/** Agents qui tiennent à la fois, à la louche : ≈ 1 Go chacun, 1,5 Go gardés pour le système ; 4 Go sur un Mac, où
 * macOS et les apps ouvertes de son propriétaire en prennent bien plus. */
export const agentRoom = (ramGb: number, mac: boolean) => Math.max(1, Math.floor(ramGb - (mac ? 4 : 1.5)))

async function machine(deps: SetupDeps): Promise<MachineInfo> {
  const f = await facts().catch(() => null)
  const virt = f?.virt ?? ''
  const mac = process.platform === 'darwin'
  const battery = (() => {
    try {
      return fs.readdirSync('/sys/class/power_supply').some((d) => d.startsWith('BAT'))
    } catch {
      return false
    }
  })()
  const wsl = virt === 'wsl' || /microsoft/i.test(read('/proc/version'))
  // (WEEVILS_DISCOVER=0 : discover.ts ne sonde rien ; la batterie d'un Mac se lit quand même, comme /sys ci-dessus.)
  const laptop = mac ? (f?.laptop ?? (await macFacts()).laptop) : !!f?.laptop || battery
  const kind = machineKind({ wsl, mac, virt, laptop, publicIp: !!f?.publicIp, provider: !!f?.provider })
  const uptimeDays = os.uptime() / 86400
  // A Mac is kept awake only while its agents work (caffeinate, server/platform.ts): it sleeps when idle, so its
  // uptime counts sleep too and says nothing about being always on.
  const dozes = mac
  const alwaysOn = kind === 'laptop' || kind === 'wsl' ? false : kind === 'desktop' ? (uptimeDays > 3 && !dozes ? true : null) : true
  // Dans un conteneur, les limites qui comptent sont celles du cgroup (--cpus, --memory), pas celles de l'hôte.
  const quota = /^(\d+)\s+(\d+)/.exec(read('/sys/fs/cgroup/cpu.max'))
  const memMax = Number(read('/sys/fs/cgroup/memory.max').trim())
  const cpus = Math.min(os.cpus().length || 1, quota ? Math.max(1, Math.ceil(Number(quota[1]) / Number(quota[2]))) : Infinity)
  const ramGb = (Number.isFinite(memMax) && memMax > 0 && memMax < os.totalmem() ? memMax : os.totalmem()) / 2 ** 30
  const feed = deps.feed()
  const others = feed.machines.filter((m) => m.id !== MACHINE.id && m.online !== false).map((m) => m.name)
  const remote = others.length ? await deps.remoteFacts().catch(() => []) : []
  const user = f?.user || os.userInfo().username
  const publicHost = (() => {
    try {
      return PUBLIC_URL ? new URL(PUBLIC_URL).hostname : ''
    } catch {
      return ''
    }
  })()
  const host = MACHINE.name || os.hostname()
  return {
    kind,
    mac,
    os: (mac && f?.os) || osName(),
    cpus,
    ramGb,
    uptimeDays,
    alwaysOn,
    provider: f?.provider,
    host,
    user,
    sshTarget: `${user}@${(f?.publicIp && f.ip) || (kind === 'vps' || kind === 'server' ? publicHost : '') || os.hostname()}`,
    agents: agentRoom(ramGb, mac),
    others,
    othersAlwaysOn: remote.some((r) => (r.virt && SERVER_VIRT.test(r.virt) && r.publicIp) || !!r.provider || (r.virt && CONTAINER_VIRT.test(r.virt) && r.virt !== 'wsl')),
  }
}

/** Le quota des abonnements, en clair (« Claude max session 12 % · semaine 40 % »). */
async function quotaLines(): Promise<string[]> {
  const q = await quotas().catch(() => null)
  if (!q) return []
  const t = tr(M)
  const out: string[] = []
  for (const [tool, info] of [['Claude', q.claude], ['Codex', q.codex]] as const) {
    if (!info?.ok || !info.windows.length) continue
    out.push(t.quotaLine(tool, info.plan ?? '', info.windows.filter((w) => w.kind !== 'model').map((w) => t.quotaWindow(w.kind, Math.round(w.percent))).join(', ')))
  }
  return out
}

// ---------------------------------------------------------------- fichier de config

/** Écrit des clés dans ~/.config/weevils/env (remplace la ligne existante, sinon ajoute) et dans l'environnement du
 * serveur, pour que le changement prenne aussitôt. Valeur vide = clé vidée. Jamais journalisé. */
/** For weevboss: what kind of public address this is, and the command that changes it (server/stable-address.ts). */
function addressNote(url: string): string {
  const handle = process.env.WEEVILS_LINK_HANDLE?.trim()
  if (handle) return ` · stable address through the weevils relay, name ${handle} (weevils address claim <name> renames it, weevils address release gives it back)`
  if (isTunnelUrl(url)) return ' · Cloudflare quick tunnel: changes at each restart (weevils address claim <name> gives a permanent https://<name>.tryweevils.scarville.tech)'
  return ''
}

export function writeConfig(changes: Record<string, string>) {
  const lines = read(CONFIG_FILE).split('\n')
  if (lines.at(-1) === '') lines.pop()
  for (const [k, raw] of Object.entries(changes)) {
    // i18n-ignore : erreur de programmation, jamais montrée
    if (!/^[A-Z][A-Z0-9_]*$/.test(k)) throw new Error(`bad key ${k}`)
    const v = raw.replace(/[\r\n]+/g, ' ').trim()
    const live = lines.findIndex((l) => new RegExp(`^\\s*${k}\\s*=`).test(l))
    const example = lines.findIndex((l) => new RegExp(`^\\s*#\\s*${k}\\s*=`).test(l))
    const line = `${k}=${v}`
    if (live >= 0) lines[live] = line
    else if (example >= 0) lines.splice(example + 1, 0, line)
    else lines.push(line)
    if (v) process.env[k] = v
    else delete process.env[k]
  }
  fs.mkdirSync(path.dirname(CONFIG_FILE), { recursive: true })
  const tmp = `${CONFIG_FILE}.${process.pid}.tmp`
  fs.writeFileSync(tmp, lines.join('\n') + '\n', { mode: 0o600 })
  fs.renameSync(tmp, CONFIG_FILE)
}

/** What weevils' own config file holds under a name ('' when nothing). */
const configValue = (name: string): string => new RegExp(`^\\s*${name}\\s*=\\s*(\\S.*)$`, 'm').exec(read(CONFIG_FILE))?.[1].trim() ?? ''

// ---------------------------------------------------------------- gestes et astuces (pour weevboss)

/** Chaque geste de l'app, et l'id (hints.json) qui dit qu'il a été vu ou fait. */
export const GESTURES: [id: string, seen: string, what: string][] = [
  ['voice', 'voice', 'tap the weevboss logo to talk, tap again to stop, once more to send'],
  ['repos', 'repos', 'swipe the feed left: every GitHub repo; + pins one to the feed'],
  ['calm', 'calm', 'pinch the feed: conversation mode (only the messages); pinch again to come back'],
  ['back', 'g-back', 'on a page, swipe right from the left edge: back'],
  ['collapse', 'g-collapse', 'pull the open weevboss thread down: it folds back'],
  ['copy', 'g-copy', 'long-press a message: copies it whole'],
  ['ask', 'g-ask', 'in an open thread, tap a word (or slide across several): ask about it, typed or by voice with the logo'],
  ['fold', 'g-fold', 'tap a project name: fold or unfold it'],
  ['newSession', 'newSession', 'the + of a project: a new claude or codex session there'],
  ['devil', 'devil', 'the little devil next to the logo: switch this thread to the other model'],
  ['h24', 'h24', 'the auto band at the bottom: what runs on its own, and background tasks to accept with one tap'],
]

/** Astuces d'usage, données une fois chacune au bon moment. */
export const TIPS: [id: string, what: string][] = [
  ['liveUi', `ask me to change this interface (colors, layout, a new button): I hand it to a session in the weevils clone (${CLONE}) and it updates live`],
  ['files', "explore any machine's files: bottom band, the machine, then /"],
  ['photo', 'the + in the composer: send me a photo, a screenshot or a file'],
  ['ultracode', 'say “ultracode” for a big job: the session deploys several agents in parallel'],
  ['model', 'ask me “opus”, “max effort”, “fast” or “compact” for a session: I type the right slash command'],
  ['newRepo', 'tell me an idea that fits no repo: I create the repo and open a session in it'],
  ['settings', 'bottom band: language, theme, tips'],
]

// ---------------------------------------------------------------- installer : la marche à suivre exacte

/** gh sans gestionnaire de paquets : l'archive officielle, dans ~/.local/bin. Sur un Mac c'est un zip (gh_x_macOS_arm64.zip). */
export function ghNoSudo(platform: NodeJS.Platform = process.platform, cpu: string = os.arch()): string {
  const arch = cpu === 'arm64' ? 'arm64' : 'amd64'
  const latest = (asset: string) => `"$(curl -fsSL https://api.github.com/repos/cli/cli/releases/latest | grep -o 'https://[^"]*${asset}' | head -1)"`
  if (platform === 'darwin')
    return `mkdir -p ~/.local/bin && d=$(mktemp -d) && curl -fsSLo "$d/gh.zip" ${latest(`macOS_${arch}.zip`)} && unzip -qo "$d/gh.zip" -d "$d" && mv "$d"/gh_*_macOS_${arch}/bin/gh ~/.local/bin/ && rm -rf "$d"`
  return `mkdir -p ~/.local/bin && curl -fsSL ${latest(`linux_${arch}.tar.gz`)} | tar xz -C /tmp && mv /tmp/gh_*_linux_${arch}/bin/gh ~/.local/bin/`
}

export function ghInstall(s: SetupState): string {
  if (s.pkg === 'brew') return 'brew install gh'
  if (s.machine.mac) return ghNoSudo('darwin')
  if (s.sudo !== 'yes' || !s.pkg) return ghNoSudo()
  return { apt: 'sudo apt update && sudo apt install -y gh', dnf: 'sudo dnf install -y gh', pacman: 'sudo pacman -S --noconfirm github-cli' }[s.pkg]
}

export function edgeInstall(s: SetupState): string {
  if (s.tools.pipx) return 'pipx install edge-tts'
  if (s.pkg === 'brew') return 'brew install pipx && pipx install edge-tts'
  if (s.tools.uv) return 'uv tool install edge-tts'
  if (s.sudo === 'yes' && s.pkg === 'apt') return 'sudo apt install -y pipx && pipx ensurepath && pipx install edge-tts'
  if (s.sudo === 'yes' && s.pkg === 'dnf') return 'sudo dnf install -y pipx && pipx ensurepath && pipx install edge-tts'
  if (s.sudo === 'yes' && s.pkg === 'pacman') return 'sudo pacman -S --noconfirm python-pipx && pipx ensurepath && pipx install edge-tts'
  return 'curl -LsSf https://astral.sh/uv/install.sh | sh && ~/.local/bin/uv tool install edge-tts'
}

/** Ce que weevilsd installe lui-même, sans sudo interactif (rien à taper pour l'utilisateur). */
export function installCommand(what: 'claude' | 'gh' | 'edge' | 'codex', s: SetupState): string {
  if (what === 'claude') return 'curl -fsSL https://claude.ai/install.sh | bash'
  if (what === 'gh') return ghInstall(s)
  if (what === 'edge') return edgeInstall(s)
  // Toujours dans ~/.local/bin, là où weevils le cherche, quel que soit le Node installé (Homebrew, nvm, un paquet).
  return 'npm i -g --prefix ~/.local @openai/codex'
}

/** Ce qui est là et ce qui manque, en clair, avec un bouton par brique manquante (l'app, jamais de commande). */
export function installStatus(s: SetupState): string {
  const t = tr(M)
  const have: string[] = []
  const missing: [string, Brick][] = []
  const add = (ok: boolean, name: string, brick: Brick) => (ok ? have.push(name) : missing.push([name, brick]))
  add(s.claude.installed && s.claude.logged, 'Claude Code', 'claude')
  add(s.github.logged, 'GitHub', 'github')
  add(!!s.voice.spoken, t.voiceName, 'voice')
  add(s.codex.installed && s.codex.logged, 'Codex', 'codex')
  const parts = [have.length ? t.installHave(s.machine.os, have) : '']
  parts.push(missing.length ? `${t.installMissing(missing.map(([n]) => n))} ${missing.map(([, b]) => `[[setup:${b}]]`).join(' ')}` : t.installAll)
  return parts.filter(Boolean).join(' ')
}

/** Pour weevboss seul (« weevils setup install ») : tout ce qui manque, dans l'ordre, en commandes qu'il lance lui-même. */
export function installPlan(s: SetupState): string {
  const t = tr(M)
  const blocks: string[] = []
  const have: string[] = []
  // Homebrew installe sans sudo, avec le compte de l'utilisateur.
  const can = s.sudo !== 'no' || s.pkg === 'brew'
  const noBrew = s.machine.mac && !s.pkg
  const base = (['git', 'tmux', 'curl', 'python3', 'qrencode'] as const).filter((x) => !s.tools[x])
  for (const x of ['git', 'tmux', 'curl', 'python3'] as const) if (s.tools[x]) have.push(x)
  if (base.length && can && s.pkg) {
    const names = s.pkg === 'pacman' ? base.map((b) => (b === 'python3' ? 'python' : b)) : base
    blocks.push({ apt: `sudo apt update && sudo apt install -y ${names.join(' ')}`, dnf: `sudo dnf install -y ${names.join(' ')}`, pacman: `sudo pacman -S --noconfirm ${names.join(' ')}`, brew: `brew install ${names.join(' ')}` }[s.pkg])
  }
  if (s.tools.node < 22) {
    if (s.pkg === 'brew') blocks.push('brew install node')
    else if (can && s.pkg === 'apt') blocks.push('curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt install -y nodejs')
    else if (can && s.pkg === 'dnf') blocks.push('sudo dnf install -y nodejs22')
    else if (can && s.pkg === 'pacman') blocks.push('sudo pacman -S --noconfirm nodejs npm')
    else if (!noBrew) blocks.push('curl -fsSL https://fnm.vercel.app/install | bash && ~/.local/share/fnm/fnm install 22')
  } else have.push(`node ${s.tools.node}`)
  if (!s.claude.installed) blocks.push('curl -fsSL https://claude.ai/install.sh | bash')
  else have.push('claude')
  if (!s.github.installed) blocks.push(ghInstall(s))
  else have.push('gh')
  if (s.voice.spoken !== 'edge' && s.voice.spoken !== 'cartesia') blocks.push(edgeInstall(s))
  else if (s.voice.spoken === 'edge') have.push('edge-tts')
  if (!s.codex.installed) blocks.push(installCommand('codex', s))
  else have.push('codex')
  const logins = [!s.claude.logged, !s.github.logged, !s.codex.logged].filter(Boolean)
  const fence = (c: string) => (c.includes('\n') ? '```sh\n' + c + '\n```' : '`' + c + '`')
  // Un Mac sans Homebrew : les outils de base et Node.js passent par l'installateur de weevils, qui l'apporte.
  const brewFirst = noBrew && (base.length > 0 || s.tools.node < 22)
  const parts = [t.installIntro(s.machine.os, blocks.length > 0 || brewFirst)]
  if (brewFirst) parts.push(t.installNoBrew(s.clone))
  if (!can && blocks.length) parts.push(t.installNoSudo)
  parts.push(...blocks.map(fence))
  if (have.length) parts.push(`${t.installDone} ${have.join(', ')}.`)
  if (logins.length) parts.push(t.installLogins)
  return parts.join('\n\n')
}

// ---------------------------------------------------------------- deviner la brique d'une question (sans modèle)

/** Mots qui désignent une brique, en français et en anglais ; le premier qui colle gagne. */
const GUESS: [Brick, RegExp][] = [
  ['history', /\b(conversations?|historique|history|old (chats|sessions)|anciennes? (sessions?|conversations?)|ramener|bring (over|my))\b/i],
  ['install', /\b(install|installer|installe|installation|setup|que dois|what do i need|dépendances?|dependencies)\b/i],
  ['devil', /\b(diable|devil|abliterat\w*|open.?weight|ollama|lm ?studio|vllm|openrouter)\b/i],
  ['github', /\b(github|gh|repos?|dépôts?)\b/i],
  ['voice', /\b(voix|voice|dict\w*|micro|cartesia|parler|speak|talk)\b/i],
  ['connector', /\b(connecteur|connector|mcp|claude\.ai)\b/i],
  ['mail', /\b(e-?mails?|courriel|gmail|chatgpt|pont|bridge)\b/i],
  ['shortcut', /\b(siri|raccourcis?|shortcuts?|bouton action|action button)\b/i],
  ['machine', /\b(vps|serveur|server|machines?|pc|mac|ordi\w*|computer|laptop|portable|nuit|night)\b/i],
  ['push', /\b(notif\w*|prévenir|alertes?)\b/i],
  ['phone', /\b(téléphone|phone|iphone|android|qr|écran d.accueil|home screen)\b/i],
  ['reach', /\b(extérieur|dehors|outside|anywhere|partout|tailscale|domaine|domain|https)\b/i],
  ['codex', /\b(codex|openai agent)\b/i],
  ['quota', /\b(quota|abonnement|subscription|plan|limite?s?)\b/i],
  ['security', /\b(sécurité|security|code d.accès|access code|mot de passe|password)\b/i],
  ['claude', /\b(claude|connecter|login|sign in)\b/i],
]
export const guessBrick = (text: string): Brick | null => GUESS.find(([, re]) => re.test(text))?.[0] ?? null

// ---------------------------------------------------------------- le module

/** Le nom d'un hébergeur, tel qu'on le dit. */
const providerName = (p: string) => ({ hetzner: 'Hetzner', ovh: 'OVHcloud', hostinger: 'Hostinger', scaleway: 'Scaleway', digitalocean: 'DigitalOcean' })[p] ?? ''

/** La clé SSH de cette machine (créée si besoin), à poser sur la nouvelle : sa ligne publique. */
export async function sshKey(): Promise<string> {
  const key = path.join(HOME, '.ssh', 'id_ed25519')
  if (!fs.existsSync(`${key}.pub`)) {
    fs.mkdirSync(path.dirname(key), { recursive: true, mode: 0o700 })
    if (!fs.existsSync(key)) await run('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', `weevils@${os.hostname()}`, '-f', key], 15_000)
    else await run('sh', ['-c', `ssh-keygen -y -f "${key}" > "${key}.pub"`], 15_000)
  }
  return read(`${key}.pub`).trim()
}

const SSH_OPTS = ['-o', 'StrictHostKeyChecking=accept-new', '-o', 'ConnectTimeout=12', '-o', 'ServerAliveInterval=5', '-o', 'ServerAliveCountMax=2']

/** Entrer sur la machine avec la clé, sans rien demander ; la réponse décrit la machine (OS, cœurs, mémoire). En cas
 * d'échec, « out » porte la raison donnée par ssh. */
export const sshProbe = (user: string, host: string, port: number) =>
  new Promise<{ ok: boolean; out: string }>((resolve) =>
    execFile(
      'ssh',
      [...SSH_OPTS, '-o', 'BatchMode=yes', '-i', path.join(HOME, '.ssh', 'id_ed25519'), '-p', String(port), `${user}@${host}`, '. /etc/os-release 2>/dev/null; echo "${PRETTY_NAME:-$(uname -s)}"; nproc 2>/dev/null; free -m 2>/dev/null | awk \'/^Mem/{print $2}\''],
      { timeout: 25_000 },
      (err, out, errOut) => resolve(err ? { ok: false, out: String(errOut ?? '') || err.message } : { ok: true, out: String(out ?? '').trim() }),
    ),
  )

/** Poser la clé avec le mot de passe de l'hébergeur, une fois. Le mot de passe passe par l'environnement d'un petit
 * script SSH_ASKPASS (jamais sur la ligne de commande, jamais écrit sur disque ni gardé). */
export async function sshCopyKey(user: string, host: string, port: number, password: string, pub: string): Promise<{ ok: boolean; out: string }> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'weevils-askpass-'))
  const askpass = path.join(dir, 'askpass')
  fs.writeFileSync(askpass, `#!/bin/sh\nprintf '%s\\n' "$WEEVILS_ASKPASS"\n`, { mode: 0o700 })
  try {
    return await new Promise((resolve) => {
      const env = { ...process.env, SSH_ASKPASS: askpass, SSH_ASKPASS_REQUIRE: 'force', DISPLAY: process.env.DISPLAY || ':0', WEEVILS_ASKPASS: password }
      const cmd = `umask 077; mkdir -p ~/.ssh; k='${pub.replace(/'/g, '')}'; grep -qxF "$k" ~/.ssh/authorized_keys 2>/dev/null || echo "$k" >> ~/.ssh/authorized_keys`
      const p = spawn('ssh', [...SSH_OPTS, '-o', 'PubkeyAuthentication=no', '-o', 'PreferredAuthentications=password,keyboard-interactive', '-o', 'NumberOfPasswordPrompts=1', '-p', String(port), `${user}@${host}`, cmd], { env, stdio: ['ignore', 'pipe', 'pipe'], detached: true })
      let out = ''
      p.stdout.on('data', (d) => (out += d))
      p.stderr.on('data', (d) => (out += d))
      const timer = setTimeout(() => p.kill('SIGKILL'), 30_000)
      p.on('error', (e) => (clearTimeout(timer), resolve({ ok: false, out: e.message })))
      p.on('exit', (code) => (clearTimeout(timer), resolve({ ok: code === 0, out })))
    })
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

const PALETTE = ['#ff6b8a', '#3fc1f0', '#f5a524', '#7c5cff', '#22c55e', '#ff7a1a', '#e64980', '#14b8a6']
/** Un message suivi de la puce d'une brique (un bouton dessous, dans l'app). */
const chip = (text: string, brick: Brick) => `${text} [[setup:${brick}]]`
const tail = (s: string) => tr(M).masked(s.slice(-4))
const short = (e: unknown) => {
  const err = e as Error & { cause?: { code?: string } }
  return (err.cause?.code ?? err.message ?? String(e)).slice(0, 120)
}

// ---------------------------------------------------------------- ce que weevboss reçoit (jamais affiché)

/** Brancher une machine où weevilsd vient de poser sa clé. Pour weevboss, en anglais (comme le reste de son outillage). */
export function machineBrief(o: { target: string; user: string; host: string; port: number; provider: string; about: string; here: SetupState }): string {
  const ssh = `ssh${o.port !== 22 ? ` -p ${o.port}` : ''} ${o.user}@${o.host}`
  const m = o.here.machine
  const notReachable = ['laptop', 'desktop', 'wsl'].includes(m.kind) || o.here.reach === 'local'
  return [
    `Setup button: plug a machine into weevils${o.provider ? ` (a ${o.provider} VPS)` : ''}. Do every step yourself, never ask the user to type a command.`,
    which('ssh') ? `SSH from this machine already works without a password: \`${ssh}\` (key ~/.ssh/id_ed25519)${o.about ? `; it runs ${o.about}` : ''}.` : `This machine has no ssh client yet: install it first (openssh-client), then reach \`${ssh}\` (the user gave its address in the setup flow; if a password is needed, put the [[setup:machine]] chip so they type it in the masked field).`,
    notReachable
      ? `This machine (${m.host}, ${m.kind}) is not always on or not reachable from the internet, so the new machine should become the main one: install weevils there as the main machine (README / docs/install.md in ${o.here.clone}), make this machine its secondary, then give the user the new app address with its sign-in link.`
      : `Install weevils on it as a secondary machine of this one (${m.host}), following "Several machines" in ${o.here.clone}/docs/install.md: it needs to ssh back to this machine without a password, so authorize its key here. Check it shows up under \"other machines\" in \`weevils setup\`.`,
    // Un Mac : jamais systemctl, et personne n'y entre en SSH (« Session à distance » est coupée d'origine).
    m.mac ? 'This machine is a Mac: weevils runs here as a launchd agent (label com.github.sc4rville.weevilsd, its output in ~/.local/share/weevils/weevilsd.log), so use `~/.local/bin/weevils-service` (start, stop, restart, status, logs), never systemctl, and nothing on it needs admin rights. Do not count on anything reaching this Mac over ssh: Remote Login is off by default, and the user is not to be asked to turn it on.' : '',
    'Then tell the user in two short sentences what changed.',
  ].filter(Boolean).join(' ')
}

/** Rendre weevils joignable de partout : un domaine vérifié, ou Tailscale. Sur un Mac : Tailscale seulement (install.sh
 * y refuse --domain), par son app, sans sudo. */
export function reachBrief(s: SetupState, domain: string): string {
  const never = 'Do every step yourself, never ask the user to type a command.'
  if (s.machine.mac) return reachBriefMac(s)
  if (domain)
    return `Setup button: switch weevils to https on ${domain}, which already resolves to this machine. ${never} Run \`${s.clone}/install.sh --yes --domain ${domain}\` (it sets up Caddy and the certificate; sudo works here without a password), check that https://${domain}/api/me answers, then tell the user the new address and put the [[setup:phone]] chip so they get its sign-in code and link.`
  return `Setup button: make weevils reachable from anywhere with Tailscale. ${never} Install Tailscale on this machine (https://tailscale.com/install.sh; sudo works here without a password), run \`sudo tailscale up\` in the background and give the user the sign-in link it prints, as a link. Once it is signed in, run \`sudo tailscale serve --bg ${s.port}\`, set WEEVILS_PUBLIC_URL in ~/.config/weevils/env to the https://….ts.net address it serves, and restart weevils (weevils-service restart). Then tell the user to install the Tailscale app on their phone with the same account, and put the [[setup:phone]] chip for the sign-in link.`
}

/** Tailscale sur un Mac : l'app (App Store ou tailscale.com), dont la commande marche sans sudo. Elle ne s'installe pas
 * sans son propriétaire (une extension réseau à autoriser, un compte) : un lien pour lui, jamais une commande. */
function reachBriefMac(s: SetupState): string {
  const app = '/Applications/Tailscale.app/Contents/MacOS/Tailscale'
  return [
    'Setup button: make weevils reachable from anywhere with Tailscale, on this Mac. Run every command yourself, never ask the user to type one; nothing here needs admin rights or a password.',
    `Find the Tailscale command, written <tailscale> below: \`tailscale\` in the PATH, else \`${app}\` (the app carries it).`,
    'If neither exists, Tailscale is not installed and you cannot install it for them: give the user this link, as a link, https://tailscale.com/download/mac, ask them to install the app, open it and sign in, and to tell you when it is done. Stop there until they answer, then look again.',
    'Run `<tailscale> status --json`: when BackendState is not "Running", ask the user to open the Tailscale app on the Mac and sign in (no command), and wait for them.',
    `Once it is running, run \`<tailscale> serve --bg ${s.port}\`. If it prints a link to turn on HTTPS for their tailnet, give the user that link, wait until they say it is done, and run it again.`,
    `Read this Mac's name in \`<tailscale> status --json\` (Self.DNSName, without the final dot), then run \`${s.clone}/install.sh --agent --url https://<that name>\` the way step 4 of ${s.clone}/AGENTS.md says (in the background, until its summary): it records the address and restarts weevils, so the app may drop for a few seconds. Check that https://<that name>/api/me answers.`,
    'Then tell the user to install the Tailscale app on their phone with the same account, and put the [[setup:phone]] chip for the sign-in link.',
  ].join(' ')
}

export class Setup {
  private p: Persisted
  private cache: { at: number; v: SetupState } | null = null
  private deps: SetupDeps
  /** Les installations en cours (un double tap n'en lance pas deux). */
  private jobs = new Map<string, Promise<{ ok: boolean; why: string }>>()
  /** « claude auth login » qui attend le code de la page de connexion. */
  private codexLogin: ChildProcess | null = null
  private codexLoginStarting: Promise<boolean> | null = null
  private codexLoginShown = false
  /** « gh auth login » waiting for the code to be typed on github.com, and what the thread showed for it. */
  private githubLogin: ChildProcess | null = null
  private githubShown: string | null = null
  /** GitHub's sign-in started from the person's own link (the sync line says the rest) rather than for weevboss. */
  private githubForSync = false
  /** « npm login » waiting for its page to be approved, and what the thread showed for it. */
  private npmProc: ChildProcess | null = null
  private npmShown: string | null = null
  /** Secrets asked for while a sign-in by link is under way: saved under their name once it is done. */
  private keysWaiting = { github: new Set<string>(), npm: new Set<string>() }
  private syncing = false
  private syncFailedAt = 0
  /** Sur un Mac, « joignable de partout » part chez weevboss dès le tap : quand, pour qu'un double tap ne le confie pas deux fois. */
  private reachAt = 0
  /** La dernière explication postée par une puce : un second tap ne la répète pas. */
  private lastAsk: { brick: Brick; id: string; text: string } | null = null
  /** Le dernier message écrit (ou retrouvé) au nom de weevboss : l'app l'amène sous les yeux après une puce. */
  lastSaid: string | null = null
  /** The official sign-in page the tap that asked for it opens at once (Claude), handed out once. */
  private openUrl: string | undefined
  /** The last Claude sign-in link said in the thread: said again only once it has scrolled away (guestReply). */
  private linkSaid = ''
  takeOpen(): string | undefined {
    const u = this.openUrl
    this.openUrl = undefined
    return u
  }
  /** « claude auth login » en train de démarrer : deux demandes coup sur coup partagent le même (une seule adresse). */
  private loginStarting: Promise<string> | null = null

  constructor(deps: SetupDeps) {
    this.deps = deps
    this.p = (() => {
      try {
        const raw = JSON.parse(fs.readFileSync(FILE, 'utf8')) as Partial<Persisted>
        return { log: (raw.log ?? []).filter((m) => !m.id.startsWith('demo-')), marks: raw.marks ?? {}, bossSeenAt: raw.bossSeenAt ?? 0, device: raw.device, welcomed: raw.welcomed, claudeLogged: raw.claudeLogged, codexWaiting: raw.codexWaiting, githubLogged: raw.githubLogged, pending: raw.pending, memorySeen: raw.memorySeen, firstRun: raw.firstRun, joining: raw.joining, hidden: raw.hidden, guestTurns: raw.guestTurns, journey: raw.journey, remoteLogins: raw.remoteLogins }
      } catch {
        return { log: [], marks: {}, bossSeenAt: 0 }
      }
    })()
    void github()
    // Une connexion faite dans un terminal (claude, gh auth login) : weevboss le remarque et le dit.
    setInterval(() => void this.watch(), 5000).unref()
  }

  private save() {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true })
      fs.writeFileSync(FILE, JSON.stringify({ ...this.p, log: this.p.log.slice(-120) }))
    } catch {
      /* disque plein : gardé en mémoire */
    }
  }

  /** Ce que l'app doit savoir pour ses bulles (renvoyer vers weevboss quand un réglage manque). Rapide : pas de sous-processus. */
  providers() {
    return { claude: providerStatus('claude').installed || !!which('curl'), codex: providerStatus('codex').installed || !!which('npm') }
  }

  async chooseProvider(tool: Tool, device?: Device) {
    if (!this.providers()[tool]) throw new Error(tr(M).providerUnavailable(tool === 'codex' ? 'Codex' : 'Claude Code'))
    writeConfig({ WEEVILS_PROVIDER: tool })
    this.cache = null
    this.deps.bump()
    return this.ask(tool, device)
  }

  flags() {
    return { provider: preferredTool(), ready: providerReady(), providers: this.providers(), codex: codexLogged(), claude: claudeLogged(), voice: !!(cartesia() || edgeTts()), dictation: !!openaiKey(), github: ghCache?.v.logged ?? true, welcomed: !!this.p.welcomed, syncing: !!this.p.marks['sync:start'] && !this.p.marks['vault:summary'] }
  }

  /**
   * Les messages écrits au nom de weevboss (et les réponses des parcours), à mêler à son fil. A sign-in prompt (a line
   * of weevils' carrying the Claude or Codex sign-in chip) is gone as soon as that sign-in works: kept in the log, never
   * shown to a signed-in person (Scarville, 2026-11-21: five « Sign in to Claude Code to continue with this agent » left
   * from a moment on 11-18 when Claude looked signed out).
   */
  messages = () => staleSignIns(this.p.log, { claude: claudeLogged(), codex: codexLogged() })
  welcomed = () => !!this.p.welcomed

  /** Le seul passage des messages automatiques de weevboss (parcours, confirmations, coupures) et de leurs réponses.
   * `once` (les explications d'une brique, ask()) : un texte identique posté il y a peu n'est pas répété ; on renvoie l'id
   * du message existant, que l'app ramène sous les yeux (une brique relancée). Jamais pour le reste : un nouvel essai, une
   * nouvelle coupure, ce que dit l'utilisateur ont leur bulle, en bas du fil (les détections ont leur propre garde). */
  private add(role: 'user' | 'assistant', text: string, once = false, win?: Omit<Win, 'at'>) {
    const id = `setup-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const same = once ? this.p.log.slice(-12).findLast((m) => m.role === role && m.text === text && Date.now() - m.at < REPEAT_MS) : undefined
    if (same) {
      this.deps.bump()
      return (this.lastSaid = same.id)
    }
    const last = this.p.log.at(-1)?.at ?? 0
    const at = Math.max(Date.now(), last + 1)
    this.p.log.push({ id, role, text, at, ...(win ? { win: { ...win, at } } : {}) })
    this.save()
    this.deps.bump()
    return (this.lastSaid = id)
  }
  say = (text: string, once = false) => this.add('assistant', text, once)
  /** A line of weevils' rewritten where it is (a blocking question answered since, server/blocking-asks.ts). */
  edit(id: string, text: string) {
    const m = this.p.log.find((x) => x.id === id)
    if (!m || m.text === text) return
    m.text = text
    this.save()
    this.deps.bump()
  }
  /** A line that announces a real win, proven by the state that triggers it: the app celebrates it once. */
  sayWin = (text: string, win: Omit<Win, 'at'>) => this.add('assistant', text, false, win)
  userSays = (text: string) => this.add('user', text)

  /** Un secret demandé par un agent ([[setup:key:NOM]]) : écrit dans la config, jamais montré (pas même la fin) ni
   * journalisé ; le fil dit seulement qu'il est enregistré. A key its provider clearly refuses is not kept: the field
   * says why and stays open. */
  async saveKey(name: string, value: string) {
    const v = value.trim()
    if (!isSecretName(name) || !v || v.length > 4096 || /[\r\n]/.test(v)) throw new Error(tr(M).badSecret)
    const verdict = await (this.deps.checkKey ?? checkKey)(name, v)
    if (verdict === 'refused') throw new Error(tr(M).keyRefused(name))
    writeConfig({ [name]: v })
    this.userSays(tr(M).keyTyped(name))
    this.say(verdict === 'ok' ? tr(M).keyChecked(name) : tr(M).keySaved(name))
    console.log(`[setup] secret enregistré : ${name}`)
    this.deps.bump()
  }

  /** This secret, when the machine already has it: under its name in the shell's settings, kept by the provider's own
   * tool, or (GitHub) the sign-in gh holds. Never one already in weevils' config: asking again means replacing it. */
  private async machineKey(name: string): Promise<FoundKey | null> {
    if (keySource(name).login === 'github') {
      const gh = which('gh')
      if (gh && (await github(true)).logged) {
        // gh's own sign-in, not a token of the environment (it may be the very one being replaced).
        const env = shellEnv()
        delete env.GH_TOKEN
        delete env.GITHUB_TOKEN
        const r = await run(gh, ['auth', 'token', '--hostname', 'github.com'], 6000, env)
        if (r.ok && r.out) return { value: r.out, from: 'tool' }
      }
    }
    const env = { ...process.env }
    if (configValue(name)) delete env[name]
    return findKey(name, HOME, env)
  }

  /** Found on the machine and not refused by its provider: saved under its name. True when it was. */
  private async adoptKey(name: string, say: (found: FoundKey) => string): Promise<boolean> {
    const found = await this.machineKey(name)
    if (!found) return false
    // The very one weevils already keeps: nothing to write, nothing to ask.
    if (found.value === configValue(name)) return this.say(tr(M).keySaved(name), true), true
    if ((await (this.deps.checkKey ?? checkKey)(name, found.value)) === 'refused') return false
    writeConfig({ [name]: found.value })
    this.say(say(found))
    console.log(`[setup] secret trouvé sur la machine : ${name}`)
    return true
  }

  /** The secrets asked for during a sign-in by link (GitHub, npm), now that it is done. */
  private async adoptWaiting(kind: 'github' | 'npm') {
    const names = [...this.keysWaiting[kind]]
    this.keysWaiting[kind].clear()
    for (const name of names) await this.adoptKey(name, () => tr(M).keySaved(name)).catch((e) => console.log(`[setup] ${name}: ${short(e)}`))
  }

  /**
   * A key or a token an agent needs ([[setup:key:NAME]] tapped, or « weevils setup key NAME »): never typed when
   * weevils can get it (shared/key-sources.ts). 'found': it was on this machine, saved, nothing to do · 'link': a
   * sign-in by link is in the thread, weevils saves the secret once it is approved · 'field': the masked field, with
   * the provider's page that creates the key next to it (an agent's ask posts the sentence that carries both).
   */
  async askKey(name: string, by: 'app' | 'agent' = 'app'): Promise<KeyAsk['state']> {
    const t = tr(M)
    if (!isSecretName(name)) throw new Error(t.badSecret)
    if (await this.adoptKey(name, (f) => t.keyFound(name, f.from))) return this.deps.bump(), 'found'
    const { login, create } = keySource(name)
    if (login) {
      this.keysWaiting[login].add(name)
      const r = login === 'github' ? await this.githubDevice() : await this.npmLogin()
      if (r === 'posted') return 'link'
      // Signed in meanwhile: what it left on the machine is the secret.
      if (r === 'signed-in' && (await this.adoptKey(name, () => t.keySaved(name)))) return this.keysWaiting[login].delete(name), 'found'
      this.keysWaiting[login].delete(name)
    }
    if (by === 'agent') this.say(t.keyAsk(name, create), true)
    return 'field'
  }

  async detect(force = false): Promise<SetupState> {
    if (!force && this.cache && Date.now() - this.cache.at < 15_000) return this.cache.v
    // Claude Code's own word on its sign-in, not a trace of an old one (server/claude-credentials.ts).
    const [m, gh, sd, quota] = await Promise.all([machine(this.deps), github(force), sudo(), quotaLines(), refreshClaudeStatus(force)])
    const https = PUBLIC_URL.startsWith('https://')
    const reach: SetupState['reach'] = PUBLIC_URL ? 'public' : HOST !== '127.0.0.1' && HOST !== 'localhost' ? 'lan' : 'local'
    const nodeMajor = Number(/^v?(\d+)/.exec(process.version)?.[1] ?? 0)
    // The bridge is opt-in now (agent keys replace it): « on » only when WEEVILS_MAIL_BRIDGE=on too.
    const mail = mailBridgeOn() ? mailConfig() : null
    const dv = devilConfig()
    const v: SetupState = {
      machine: m,
      reach,
      url: PUBLIC_URL || `http://127.0.0.1:${PORT}`,
      https,
      port: PORT,
      clone: CLONE.startsWith(HOME + path.sep) ? '~' + CLONE.slice(HOME.length) : CLONE,
      claude: { installed: !!which('claude'), logged: claudeLogged() },
      codex: providerStatus('codex'),
      github: gh,
      voice: { spoken: cartesia() ? 'cartesia' : edgeTts() ? 'edge' : null, openai: !!openaiKey(), https: https || reach === 'local' },
      devil: { plugged: !!dv, model: dv?.model },
      mail: { on: !!mail, address: mail?.address, authors: authors().filter((a) => a.emails.length).length, pending: authors().filter((a) => a.id !== BOSS && !a.via && !a.emails.length).map((a) => a.name) },
      phone: { devices: this.deps.devices(), push: this.deps.push() },
      shortcut: this.deps.shortcut(),
      security: { safe: askPermissions(), https, exposedHttp: (reach === 'lan' || (reach === 'public' && !https)) && m.kind !== 'container' },
      quota,
      pkg: pkgManager(),
      sudo: sd,
      tools: { git: !!which('git'), tmux: !!which('tmux'), curl: !!which('curl'), python3: !!which('python3'), qrencode: !!which('qrencode'), pipx: !!which('pipx'), uv: !!which('uv'), node: nodeMajor },
      projects: this.deps.feed().projects,
      projectNames: (this.deps.feed().names ?? []).slice(0, 8),
      connector: process.env.WEEVILS_CONNECTOR?.trim() === '1',
      vault: await vault(gh, ['code', 'history', 'summary', 'export'].filter((x) => this.p.marks[`vault:${x}`])),
    }
    this.cache = { at: Date.now(), v }
    return v
  }

  // ---------------------------------------------------------------- accueil

  /** First launch: the app opens weevboss's thread and weevboss speaks first, from what weevils detected (projects,
   * other machines, subscriptions signed in). That is all of onboarding: a conversation. When no subscription is signed
   * in yet, the hello carries Claude's sign-in link (or Codex's code follows), and the code is pasted in the chat
   * (offline()). An installation that already talked to weevboss is not welcomed. */
  async welcome(device: Device): Promise<string | undefined> {
    if (this.p.welcomed) return
    this.labStep({ kind: 'welcome', device })
    this.p.welcomed = true
    this.welcoming = true
    try {
      return await this.hello(device)
    } finally {
      this.welcoming = false
    }
  }

  /** The hello is being made (its first turn may take 20 s): watch() waits, so it never starts a second first turn, nor
   *  says « connected » before the hello itself. */
  private welcoming = false

  private async hello(device: Device): Promise<string | undefined> {
    this.p.device = device
    let s = await this.detect(true)
    // Claude Code says it is signed in: one real turn first, so the hello never says « connected » on a login Claude
    // refuses (an old token Claude Code still holds). Refused: the hello carries the sign-in instead. No answer within
    // 20 s, or no answer either way (2026-12-04, the father's Mac again): never « connected » on Claude Code's word; the
    // hello says weevils is checking, and the turn still running says « connected » when it answers (claudeCameIn).
    let checking: Promise<Confirmation> | null = null
    let proven = false
    if (s.claude.logged && preferredTool() !== 'codex') {
      const turn = this.firstTurn()
      const r = await Promise.race([turn, sleep(this.deps.helloWait ?? 20_000).then(() => null)])
      if (r?.v === 'refused') {
        console.log(`[setup] hello: Claude Code holds a login Claude refuses (${r.why})`)
        claudeRefused()
        s = await this.detect(true)
      } else if (r?.v === 'ok') proven = true
      else {
        console.log(`[setup] hello: Claude Code says signed in, its first turn gave no answer yet (${r?.why ?? 'still running after 20 s'})`)
        checking = r ? Promise.resolve(r) : turn
      }
    }
    this.p.claudeLogged = preferredTool() === 'codex' ? s.claude.logged : proven
    if (proven) this.provenSig = claudeLoginSig()
    this.p.githubLogged = s.github.logged
    let mid: string | undefined
    if (!this.deps.hasHistory()) {
      const ready = providerReady()
      const tool = providerTool(this.providers())
      // Claude Code here and signed out: its sign-in link goes in the hello itself (a few seconds at most; later, it
      // follows on its own: the same sign-in, askClaude below).
      const link = !ready && tool === 'claude' && s.claude.installed ? await Promise.race([this.startClaudeLogin().catch(() => ''), sleep(8000).then(() => '')]) : ''
      if (link) this.linkSaid = link
      // What the pass offers to put in order (server/welcome-pass.ts): counted in a few seconds at most.
      const convs = await Promise.race([this.convStats().catch(() => undefined), sleep(4000).then(() => undefined)])
      const [first, ...rest] = greeting(s, this.providers(), link, !ready && tool === 'claude' && !!guestDir(), !!checking, convs)
      mid = this.say(first)
      for (const line of rest) this.say(line)
      this.p.firstRun = { at: Date.now(), turns: 0 }
      this.p.journey = { devices0: this.deps.devices(), offers: [], ignored: 0 }
      // Ready already (and proven): the question, then how agents work. Checking: both once Claude answers (wonBrain).
      if (ready && !checking) {
        this.askWant()
        this.sayAutonomy()
      }
      if (!ready && !link) void (tool === 'codex' ? this.askCodex(s) : this.askClaude(s, false, true)).catch((e) => console.log(`[setup] ${short(e)}`))
    }
    this.save()
    this.deps.bump()
    // The first turn still running (or with no answer either way): « connected » once it answers, never before.
    if (checking) void this.claudeCameIn(checking).catch((e) => console.log(`[setup] ${short(e)}`))
    return mid
  }

  /** The first real turn of Claude Code with the login it holds now (server/claude-confirm.ts). */
  private firstTurn(): Promise<Confirmation> {
    return (this.deps.confirmClaude ?? confirmClaude)()
  }

  /** One first turn at a time (watch() runs every 5 s, a pasted code and a tap may come together). */
  private cameIn: Promise<boolean> | null = null
  /** The login whose first turn gave no answer either way, how many times, and when to ask again. */
  private unsure = { sig: '', n: 0, at: 0, said: false }
  /** The login a first turn answered with (claudeLoginSig): proven, not asked again (another machine's check too). */
  private provenSig = ''

  /**
   * Claude Code says it is signed in (2026-12-02, a father's Mac: « Claude is connected » after a sign-in that had not
   * gone through). weevboss says « connected » only once a first real turn has answered with that login: then the
   * request kept meanwhile goes. Refused: not signed in from now on (claudeRefused, kept across a restart), said
   * plainly, and the sign-in comes back with a new link. No answer either way (the network, a timeout, a Mac busy or
   * showing a Keychain prompt): never « connected »; asked again, 30 s apart, then every few minutes, and from the
   * third time said plainly once, with a link to sign in again (2026-12-04: until then the third try took Claude Code's
   * own word, and the hello took it after 20 s). turn: a first turn already running (the hello's). True: Claude is
   * connected and was said so.
   */
  private claudeCameIn(turn?: Promise<Confirmation>): Promise<boolean> {
    return (this.cameIn ??= this.confirmThenSay(turn).finally(() => (this.cameIn = null)))
  }

  private async confirmThenSay(turn?: Promise<Confirmation>): Promise<boolean> {
    if (this.p.claudeLogged) return true
    const sig = claudeLoginSig()
    if (!turn && this.unsure.sig === sig && Date.now() < this.unsure.at) return false
    const r = await (turn ?? this.firstTurn())
    if (this.p.claudeLogged) return true
    if (r.v === 'refused') {
      console.log(`[setup] Claude Code says signed in, its first turn was refused: ${r.why}`)
      // The refusal pins the login Claude Code holds now: it holds until that login changes.
      await refreshClaudeStatus(true)
      claudeRefused()
      this.cache = null
      this.unsure = { sig: '', n: 0, at: 0, said: false }
      this.say(tr(M).claudeNotThrough(r.plan))
      await this.askClaude(await this.detect(true), true)
      this.save()
      this.deps.bump()
      return false
    }
    if (r.v === 'unsure') {
      const same = this.unsure.sig === sig
      const n = same ? this.unsure.n + 1 : 1
      console.log(`[setup] Claude Code says signed in, its first turn gave no answer (${n}): ${r.why}`)
      this.unsure = { sig, n, at: Date.now() + unsureWait(n), said: same && this.unsure.said }
      // Still no answer the third time: said once for this login, plainly, with a way to sign in again.
      if (n >= 3 && !this.unsure.said) {
        this.unsure.said = true
        this.say(tr(M).claudeSilent)
        this.save()
        this.deps.bump()
      }
      return false
    }
    this.unsure = { sig: '', n: 0, at: 0, said: false }
    // Signed out meanwhile (a refused turn, a logout): nothing to say.
    if (!claudeLogged()) return false
    this.p.claudeLogged = true
    this.provenSig = claudeLoginSig()
    this.save()
    console.log('[setup] Claude Code connecté (first turn answered)')
    await this.claudeReady()
    this.deps.bump()
    return true
  }

  /** Claude Code vient d'être connecté : weevboss le dit et reprend le travail en attente. GitHub vient plus tard, de
   * weevboss, quand un projet en a besoin : à ce moment-là, la personne a quelque chose à demander. */
  private async claudeReady() {
    this.cache = null
    const gh = await github().catch(() => ({ logged: true }))
    const job = this.p.pending
    // A new install: the first milestone, with what it opens and one example (or the request kept meanwhile), then the tour.
    if (this.p.firstRun && !this.p.marks['won:brain']) this.wonBrain('Claude', !!job)
    else this.say(job ? tr(M).claudeReadyJob : gh.logged ? tr(M).claudeReady : `${tr(M).claudeReady} ${tr(M).welcomeGithub}`)
    if (job && providerReady()) {
      this.p.pending = undefined
      this.save()
      await this.pass(job.text, job.brief).catch((e) => console.log(`[setup] travail confié à weevboss : échec (${short(e)})`))
    }
  }

  /** Un travail qui demande un terminal : confié à weevboss, ou gardé jusqu'à ce que Claude Code soit connecté. */
  private async handoff(text: string, brief: string) {
    if (providerReady()) return this.pass(text, brief)
    this.p.pending = { text, brief }
    this.save()
    this.say(tr(M).providerLater(preferredTool() === 'codex' ? 'Codex' : 'Claude Code'))
    await this.askProvider()
  }

  /** To weevboss, who does it in its turn; when agents ask before acting, its turn could not (no terminal): a session
   * does it and asks the user in the app at each step, and weevboss says so in one sentence. */
  private async pass(text: string, brief: string) {
    if (askPermissions() && this.deps.delegate) {
      await this.deps.delegate(text, brief)
      this.say(tr(M).delegated)
      return
    }
    await this.deps.handoff(text, brief)
  }

  /** The subscription's sign-in, by talking: Claude's link (the code is pasted in the chat) or Codex's code. */
  private async askProvider(again = false) {
    const s = await this.detect()
    if (preferredTool() === 'codex') return this.askCodex(s, again)
    await this.askClaude(s, again)
  }

  /** The one line that plugs a computer in, with a new one-time code; null when other computers cannot reach this one
   *  over SSH. The same computer pasting it again keeps its name (server/join.ts): it is also how one that lost its
   *  link comes back (Your factory, a machine that does not answer: « Copy the line »). */
  private async joinCommand(s: SetupState, extra = ''): Promise<{ npx: string | null; curl: string } | null> {
    const host = this.deps.join ? joinHost(s) : null
    if (!host || !(await (this.deps.sshd ?? sshdUp)())) return null
    const code = this.deps.join!.create(`${s.machine.user}@${host}`)
    return pasteLines('join', s.url, code, extra)
  }

  /** A fresh line for a machine of yours that does not answer any more (Your factory). It ran weevils, so it has
   *  Node.js (install.sh puts Node 22 there): the npx line, once the package is published. */
  async rejoinLine(): Promise<string | null> {
    const lines = await this.joinCommand(await this.detect())
    return lines ? (lines.npx ?? lines.curl) : null
  }

  /** The one line for a new computer, asked from Your factory's « + » (a computer): weevboss then says when it shows
   *  up, as after its own « add a machine » line. Null: other computers cannot reach this one over SSH. */
  async joinLine(): Promise<string | null> {
    const lines = await this.joinCommand(await this.detect())
    if (!lines) return null
    this.p.joining = { at: Date.now() }
    this.save()
    return lines.npx ?? lines.curl
  }

  /** Another computer's key came in through its line (server/join.ts): weevilsd says it, then says when it shows up. */
  joined(id: string) {
    this.p.joining = { at: Date.now(), id }
    this.save()
    this.say(tr(M).joinKey(id))
  }

  /** That computer's installer stopped (server/join.sh said why): weevboss says it and stops waiting for it. */
  joinFailed(id: string, why: string, fix: string) {
    if (this.p.joining?.id === id) this.p.joining = undefined
    this.save()
    this.say(tr(M).joinFailed(id, why, fix))
  }

  /** Installe un outil dans le dossier de l'utilisateur (ou par le gestionnaire de paquets si sudo marche sans mot de
   * passe). Une seule fois à la fois ; la raison d'un échec en une ligne. */
  private install(what: 'claude' | 'gh' | 'edge' | 'codex', s: SetupState) {
    const running = this.jobs.get(what)
    if (running) return running
    const job = (async () => {
      const r = await sh(installCommand(what, s))
      const bin = { claude: 'claude', gh: 'gh', edge: 'edge-tts', codex: 'codex' }[what]
      const ok = !!which(bin)
      console.log(`[setup] installation de ${what} : ${ok ? 'ok' : `échec (${lastLine(r.out)})`}`)
      this.cache = null
      ghCache = null
      return { ok, why: ok ? '' : lastLine(r.out) || tr(M).noAnswer }
    })().finally(() => this.jobs.delete(what))
    this.jobs.set(what, job)
    return job
  }

  /** Lance « claude auth login » (ou reprend celui qui attend encore) : l'adresse de la page de connexion. Deux demandes
   * pendant le démarrage (double tap) attendent le même processus : sinon deux liens, et le code du premier part au second. */
  private startClaudeLogin(): Promise<string> {
    return (this.loginStarting ??= this.spawnClaudeLogin().finally(() => (this.loginStarting = null)))
  }

  private spawnClaudeLogin(): Promise<string> {
    return claudeLogin.start(this.loginDeps())
  }

  /** The pending « claude auth login » lives in its own folder: it outlives a restart of weevilsd (server/claude-login.ts). */
  private loginDeps(): claudeLogin.LoginDeps {
    // The main account: never the folder of another Claude account that may be the active one (server/claude-accounts.ts).
    const env = shellEnv()
    if (accounts()?.dirOf(accounts()!.active) === env.CLAUDE_CONFIG_DIR) delete env.CLAUDE_CONFIG_DIR
    // While a code is being checked, Claude Code is asked again each time: the sign-in is seen as soon as it is saved.
    const logged = async () => (await refreshClaudeStatus(true), claudeLogged())
    return { dir: path.join(DATA_DIR, 'claude-login'), bin: which('claude') ?? 'claude', env, logged }
  }

  // ---------------------------------------------------------------- Claude on another machine (server/machine-claude.ts)

  /** Claude Code here as the main machine drives it from its own thread: the very sign-in weevboss's own flow drives on
   * this machine (same folder, same CLI), so a tap there and one here share it. */
  claudeHereDriver(): Here {
    return {
      installed: () => !!which('claude'),
      logged: claudeLogged,
      install: async () => this.install('claude', await this.detect()),
      start: (fresh) => (fresh ? claudeLogin.start(this.loginDeps(), true) : this.startClaudeLogin()),
      why: () => lastLine(claudeLogin.output(this.loginDeps())),
      submit: (code) => claudeLogin.submit(this.loginDeps(), code),
      // The main machine says « connected » here only once a first turn answered (asked once per login).
      confirm: async () => {
        await refreshClaudeStatus(true)
        const sig = claudeLoginSig()
        if (sig === this.provenSig) return { v: 'ok', why: '', plan: false }
        const r = await this.firstTurn()
        if (r.v === 'ok') this.provenSig = sig
        return r
      },
      refused: () => claudeRefused(),
    }
  }

  /** Sign-ins being started on another machine, by machine: a double tap waits for the same one (one link, one CLI). */
  private remoteStarting = new Map<string, Promise<boolean>>()

  private machineName(id: string) {
    const m = this.deps.feed().machines.find((x) => x.id === id)
    return m?.name || id
  }

  /** Claude's sign-in on another machine of yours, from this thread: Claude Code installed there first when it is
   * missing (the official installer, as install.sh does), then the official page's link here; the code the person
   * pastes here goes to that machine (takeRemoteCode). False: no such machine. */
  claudeOn(id: string): Promise<boolean> {
    if (id === MACHINE.id) return this.ask('claude').then(() => true)
    const running = this.remoteStarting.get(id)
    if (running) return running
    const job = this.startClaudeOn(id).finally(() => this.remoteStarting.delete(id))
    this.remoteStarting.set(id, job)
    return job
  }

  private async startClaudeOn(id: string): Promise<boolean> {
    const t = tr(M)
    const m = this.deps.feed().machines.find((x) => x.id === id)
    if (!m || !MACHINE_ID.test(id)) return false
    const name = m.name || m.id
    if (m.online === false || !this.deps.machineCall) return this.say(t.remoteClaudeAway(name)), true
    const install = m.claude?.installed === false
    if (install) this.say(t.remoteClaudeInstalling(name))
    let a: LoginAnswer
    try {
      a = await this.deps.machineCall<LoginAnswer>(id, '/api/machine/claude/login', { install: true }, install ? 6 * 60_000 : 2 * 60_000)
    } catch (e) {
      return this.say(t.remoteClaudeNoLink(name, short(e))), true
    }
    if (!a.installed) return this.say(t.remoteClaudeNoInstall(name, a.why || t.noAnswer, installCommand('claude', await this.detect()))), true
    // « Signed in » there: a first real turn answered there (server/machine-claude.ts answer).
    if (a.logged) {
      this.dropRemoteLogin(id)
      return this.say(t.remoteClaudeOk(name)), true
    }
    if (!a.url && a.why === NO_ANSWER) return this.say(t.remoteClaudeSilent(name, id)), true
    if (!a.url) return this.say(t.remoteClaudeNoLink(name, a.why || t.noAnswer)), true
    this.p.remoteLogins = { ...freshLogins(this.p.remoteLogins), [id]: Date.now() }
    this.save()
    console.log(`[setup] Claude sign-in started on ${id}`)
    this.say(t.remoteClaudeLink(name, a.url))
    this.openUrl = a.url
    return true
  }

  private dropRemoteLogin(id: string) {
    if (!this.p.remoteLogins?.[id]) return
    const { [id]: _done, ...rest } = this.p.remoteLogins
    this.p.remoteLogins = rest
    this.save()
  }

  /** A sign-in code pasted in weevboss's chat while another machine's Claude sign-in waits for one: handed to that
   * machine, never to the model; weevboss says how it went. False: not such a code, the message goes on as usual. */
  takeRemoteCode(text: string): boolean {
    const typed = withoutContext(text).trim()
    if (!this.deps.machineCall || !looksLikeLoginCode(typed)) return false
    const id = waitingFor(this.p.remoteLogins)
    if (!id) return false
    // This machine's own sign-in waits too, and started later: the code is for it.
    const here = claudeLogin.pending(this.loginDeps())
    if (here && here.at > (this.p.remoteLogins?.[id] ?? 0)) return false
    const mid = this.userSays(text)
    this.p.hidden = [...(this.p.hidden ?? []).slice(-19), mid]
    this.dropRemoteLogin(id)
    void this.forwardCode(id, typed)
    return true
  }

  private async forwardCode(id: string, code: string) {
    const t = tr(M)
    const name = this.machineName(id)
    let r: CodeAnswer
    try {
      // The code, then a first real turn there (up to a minute): « signed in » only once it answered.
      r = await this.deps.machineCall!<CodeAnswer>(id, '/api/machine/claude/code', { code }, 180_000)
    } catch (e) {
      r = { ok: false, why: short(e) }
    }
    this.cache = null
    if (r.ok) {
      console.log(`[setup] Claude Code signed in on ${id}`)
      return this.say(`${t.remoteClaudeOk(name)}${this.tryMachine(name)}`)
    }
    // Saved there, but Claude gave no answer either way: never « connected », checked again (watchRemoteClaude).
    if (r.why === NO_ANSWER) {
      this.p.remoteLogins = { ...freshLogins(this.p.remoteLogins), [id]: Date.now() }
      this.save()
      return this.say(t.remoteClaudeSilent(name, id))
    }
    this.say(t.remoteClaudeFail(name, r.why || t.noAnswer))
    await this.claudeOn(id)
  }

  /** The example to try on a new machine, when its welcome held it back (Claude was not signed in there yet). */
  private tryMachine(name: string) {
    return this.p.firstRun && this.p.marks['won:machine'] && !this.p.marks['try:machine'] ? ` ${tr(J).wonMachine(name)}` : ''
  }

  /** When each machine whose sign-in waits may be asked again whether Claude answers there. */
  private remoteCheck = new Map<string, number>()

  /** A sign-in waiting on another machine that its weevils says is done (a terminal there, a lost answer): « connected »
   *  only once that machine proved it with a first real turn there (asked at most once a minute), said once. A login
   *  Claude refuses there comes back with a new link. Says it itself (asynchronous): false. */
  private watchRemoteClaude(now = Date.now()): boolean {
    if (!this.deps.machineCall) return false
    for (const id of Object.keys(this.p.remoteLogins ?? {})) {
      const m = this.deps.feed().machines.find((x) => x.id === id)
      if (!m?.claude?.logged || (this.remoteCheck.get(id) ?? 0) > now) continue
      this.remoteCheck.set(id, now + 60_000)
      void this.verifyRemote(id, m.name || id).catch((e) => console.log(`[setup] ${id}: ${short(e)}`))
    }
    return false
  }

  private async verifyRemote(id: string, name: string) {
    const a = await this.deps.machineCall!<LoginAnswer>(id, '/api/machine/claude/login', {}, 2 * 60_000)
    if (!this.p.remoteLogins?.[id]) return
    const t = tr(M)
    if (a.logged) {
      this.dropRemoteLogin(id)
      this.say(`${t.remoteClaudeOk(name)}${this.tryMachine(name)}`)
    } else if (a.url) {
      // Refused there: that login is dead, a new sign-in started there.
      this.p.remoteLogins = { ...freshLogins(this.p.remoteLogins), [id]: Date.now() }
      this.say(`${t.remoteClaudeNotThrough(name)} ${t.remoteClaudeLink(name, a.url)}`)
      this.openUrl = a.url
    } else return
    this.save()
    this.deps.bump()
  }

  /** Codex : connexion par code (une page OpenAI, un code à y taper) ; weevboss confirme quand c'est fait. */
  private startCodexLogin(): Promise<boolean> {
    if (this.codexLogin && this.codexLogin.exitCode === null && this.codexLoginShown) return Promise.resolve(true)
    if (this.codexLoginStarting) return this.codexLoginStarting
    const job = this.launchCodexLogin()
    this.codexLoginStarting = job
    return job.finally(() => { if (this.codexLoginStarting === job) this.codexLoginStarting = null })
  }

  private async launchCodexLogin(): Promise<boolean> {
    const t = tr(M)
    if (this.codexLogin && this.codexLogin.exitCode === null) this.codexLogin.kill()
    const bin = which('codex') ?? 'codex'
    return new Promise((resolve) => {
      const proc = spawn(bin, ['login', '--device-auth'], { env: shellEnv(), stdio: ['ignore', 'pipe', 'pipe'] })
      this.codexLogin = proc
      this.codexLoginShown = false
      let out = ''
      let shown = false
      const timer = setTimeout(() => resolve(false), 25_000)
      const onData = (d: Buffer) => {
        out += d.toString()
        const clean = out.replace(ANSI, '')
        const url = /https:\/\/\S+/.exec(clean)?.[0]
        const code = /\b([A-Z0-9]{4}-[A-Z0-9]{4,})\b/.exec(clean)?.[1]
        if (url && code && !shown) {
          shown = true
          clearTimeout(timer)
          this.codexLoginShown = true
          this.p.codexWaiting = true
          this.save()
          this.say(t.codexCode(url, code))
          resolve(true)
        }
      }
      proc.stdout.on('data', onData)
      proc.stderr.on('data', onData)
      proc.on('error', () => (clearTimeout(timer), resolve(false)))
      proc.on('exit', (code) => {
        clearTimeout(timer)
        if (this.codexLogin === proc) this.codexLogin = null
        this.cache = null
        if (!shown) return resolve(false)
        if (code === 0 && codexLogged()) { if (this.p.codexWaiting) void this.codexReady() }
        else if (code !== null) this.say(t.codexFail(lastLine(out) || t.noAnswer))
      })
    })
  }

  /**
   * GitHub by talking (the vault needs it once, docs/spec/07-vault.md): gh's device sign-in, the way Codex signs in.
   * weevboss's thread gets one sentence with the code and the github.com/login/device link; once the person has typed
   * it there, weevboss is told and carries on by itself. gh is installed first when it is missing.
   */
  async githubDevice(): Promise<'signed-in' | 'posted' | 'failed'> {
    const t = tr(M)
    let s = await this.detect(true)
    if (s.github.logged) return 'signed-in'
    if (this.githubLogin && this.githubLogin.exitCode === null && this.githubShown) return this.say(this.githubShown, true), 'posted'
    if (!s.github.installed) {
      const r = await this.install('gh', s)
      if (!r.ok) return this.say(t.githubDeviceFail(r.why)), 'failed'
      s = await this.detect(true)
    }
    if (await this.launchGithubLogin()) return 'posted'
    this.say(t.githubDeviceFail(t.noAnswer))
    return 'failed'
  }

  private launchGithubLogin(): Promise<boolean> {
    const t = tr(M)
    if (this.githubLogin && this.githubLogin.exitCode === null) this.githubLogin.kill()
    // A token in the environment would make gh refuse to store a sign-in of its own.
    const env = shellEnv()
    delete env.GH_TOKEN
    delete env.GITHUB_TOKEN
    return new Promise((resolve) => {
      const proc = spawn(which('gh') ?? 'gh', ['auth', 'login', '--hostname', 'github.com', '--git-protocol', 'https', '--web', '--scopes', 'workflow'], { env, stdio: ['ignore', 'pipe', 'pipe'] })
      this.githubLogin = proc
      this.githubShown = null
      let out = ''
      const timer = setTimeout(() => resolve(false), 25_000)
      const onData = (d: Buffer) => {
        out += d.toString()
        const clean = out.replace(ANSI, '')
        const url = /https:\/\/github\.com\/login\/device[^\s]*/.exec(clean)?.[0]
        const code = /\b([A-Z0-9]{4}-[A-Z0-9]{4})\b/.exec(clean)?.[1]
        if (url && code && !this.githubShown) {
          clearTimeout(timer)
          this.githubShown = t.githubDevice(url, code)
          this.say(this.githubShown)
          resolve(true)
        }
      }
      proc.stdout.on('data', onData)
      proc.stderr.on('data', onData)
      proc.on('error', () => (clearTimeout(timer), resolve(false)))
      proc.on('exit', (code) => {
        clearTimeout(timer)
        const shown = this.githubLogin === proc && !!this.githubShown
        if (this.githubLogin === proc) this.githubLogin = null
        if (!shown) return resolve(false)
        this.githubShown = null
        if (code === 0) {
          // (Marked now: watch() must not announce this sign-in a second time, in its own words.)
          this.p.githubLogged = true
          void this.githubSignedIn().catch((e) => console.log(`[setup] GitHub: ${short(e)}`))
        }
        // gh's reason, not its own prompt lines (the code, the address).
        else if (code !== null) this.say(t.githubDeviceFail(lastLine(out.split('\n').filter((l) => !/one-time code|Open this URL|clipboard|exit status/.test(l)).join('\n')) || t.noAnswer))
      })
    })
  }

  /** The code was typed on github.com: git uses that sign-in too, and weevboss carries on with what it needed it for. */
  private async githubSignedIn() {
    ghCache = null
    this.cache = null
    const gh = await github(true)
    this.p.githubLogged = gh.logged
    this.save()
    if (!gh.logged) return
    const bin = which('gh')
    if (bin) void run(bin, ['auth', 'setup-git'], 6000)
    await this.adoptWaiting('github')
    if (!process.env.WEEVILS_GH_OWNER && gh.login) writeConfig({ WEEVILS_GH_OWNER: gh.login })
    console.log(`[setup] GitHub branché (${gh.login ?? ''})`)
    const t = tr(M)
    if (!providerReady()) return void this.say(t.githubOk(gh.login ?? ''))
    // From the person's own link: the sync line says it all (watch() says it within seconds), then the pass goes on.
    if (this.githubForSync) {
      await this.watch()
      await this.githubInPass()
      return
    }
    await this.deps.handoff(t.githubDeviceDone, githubBrief(gh.login ?? '', (await this.detect(true)).vault.state))
  }

  /**
   * npm by a link (« weevils setup npm », /#do=npm, a NPM_TOKEN asked for): npm's own web sign-in. One sentence with
   * the page to open; nothing to copy or type back, weevils says when it is done.
   */
  async npmLogin(): Promise<'signed-in' | 'posted' | 'failed'> {
    const t = tr(M)
    const npm = which('npm')
    if (!npm) return this.say(t.npmFail(t.npmMissing)), 'failed'
    const who = await run(npm, ['whoami', `--registry=${NPM_REGISTRY}`], 20_000, shellEnv())
    if (who.ok && who.out) return this.say(t.npmOk(who.out.split('\n').pop() ?? ''), true), 'signed-in'
    if (this.npmProc && this.npmProc.exitCode === null && this.npmShown) return this.say(this.npmShown, true), 'posted'
    if (await this.launchNpmLogin(npm)) return 'posted'
    this.say(t.npmFail(t.noAnswer))
    return 'failed'
  }

  private launchNpmLogin(npm: string): Promise<boolean> {
    const t = tr(M)
    if (this.npmProc && this.npmProc.exitCode === null) this.npmProc.kill()
    return new Promise((resolve) => {
      const proc = spawn(npm, ['login', '--auth-type=web', `--registry=${NPM_REGISTRY}`], { env: shellEnv(), stdio: ['ignore', 'pipe', 'pipe'] })
      this.npmProc = proc
      this.npmShown = null
      let out = ''
      const timer = setTimeout(() => resolve(false), 25_000)
      const onData = (d: Buffer) => {
        out += d.toString()
        const url = /https:\/\/www\.npmjs\.com\/login\?next=\/login\/cli\/[\w-]+/.exec(out.replace(ANSI, ''))?.[0]
        if (url && !this.npmShown) {
          clearTimeout(timer)
          this.npmShown = t.npmLink(url)
          this.say(this.npmShown)
          resolve(true)
        }
      }
      proc.stdout.on('data', onData)
      proc.stderr.on('data', onData)
      proc.on('error', () => (clearTimeout(timer), resolve(false)))
      proc.on('exit', (code) => {
        clearTimeout(timer)
        const shown = this.npmProc === proc && !!this.npmShown
        if (this.npmProc === proc) this.npmProc = null
        if (!shown) return resolve(false)
        this.npmShown = null
        if (code === 0) void this.npmSignedIn(npm).catch((e) => console.log(`[setup] npm: ${short(e)}`))
        // npm's reason, not its own prompt lines (the address, the notices).
        else if (code !== null) this.say(t.npmFail(lastLine(out.split('\n').filter((l) => !/npm notice|Login at|npmjs\.com\/login|Press ENTER|complete log|_logs/.test(l)).join('\n')).replace(/^npm (error|ERR!)\s*/i, '') || t.noAnswer))
      })
    })
  }

  private async npmSignedIn(npm: string) {
    const who = await run(npm, ['whoami', `--registry=${NPM_REGISTRY}`], 20_000, shellEnv())
    console.log('[setup] npm connecté')
    this.say(tr(M).npmOk(who.ok ? (who.out.split('\n').pop() ?? '') : ''))
    await this.adoptWaiting('npm')
    this.deps.bump()
  }

  /** Ce qui a changé tout seul (une connexion faite dans un terminal) : dit une fois. */
  private async watch() {
    let passNext = false
    let changed = this.watchJoin()
    changed = this.watchLinks() || changed
    changed = this.watchRemoteClaude() || changed
    if (!this.p.welcomed || this.welcoming) {
      if (changed) this.save()
      return
    }
    // A first turn already in flight (the hello's) says « connected » itself when it answers: not awaited here.
    if (!this.p.claudeLogged && !this.cameIn && claudeLogged() && (await this.claudeCameIn())) changed = true
    if (this.p.codexWaiting && codexLogged()) {
      changed = true
      await this.codexReady()
    }
    if (!this.p.githubLogged && !this.githubLogin && which('gh')) {
      const gh = await github()
      if (gh.logged) {
        this.p.githubLogged = true
        changed = true
        // In the pass, the sync line says it (watchSync), then the pass goes on; else said here.
        if (this.p.firstRun && !this.p.marks['pass:done']) passNext = true
        else this.say(tr(M).githubOk(gh.login ?? ''))
      }
    }
    const synced = await this.watchSync().catch((e) => (console.log(`[setup] sync: ${short(e)}`), false))
    if (synced) changed = true
    if (passNext) await this.githubInPass()
    else if (!synced && (await this.watchJourney().catch((e) => (console.log(`[setup] journey: ${short(e)}`), false)))) changed = true
    if (changed) this.save()
  }

  /**
   * The onboarding's sync (docs/spec/07-vault.md « The onboarding »), said by weevils itself, never left to a model:
   * once Claude and GitHub are both connected, the vault is made and one line says the conversations are syncing (the
   * app shows « 120 of 340 synced » under it); once every one is in, one line says they are the person's now, with the
   * recovery code one tap away; then, once the person has seen weevils work and when this machine is not on day and
   * night, the server offer, as two links (set it up now, remind you later). True when something was said.
   */
  private async watchSync(): Promise<boolean> {
    if (!providerReady() || !this.p.githubLogged || this.syncing || Date.now() - this.syncFailedAt < 5 * 60_000) return false
    const marks = this.p.marks
    const t = tr(M)
    if (!marks['sync:start']) {
      // Only once the person said yes to keeping their conversations (consent.ts): never by GitHub alone. An install
      // that kept them before (by: vault or hub) has its vault already.
      const kept = this.consented()
      if (!kept) return false
      if (kept.by !== 'person' && !this.p.firstRun && !this.githubForSync) return false
      const s = await this.detect(true)
      if (!s.github.logged) return false
      // A repository already there: a real vault (its recovery code first, weevboss asks for it), or an empty one left by
      // a setup cut short, which the setup below simply takes.
      if (s.vault.state === 'found' && marks['sync:found']) return false
      if (s.vault.state === 'on') {
        // Set up before (by hand, or by an older weevils): nothing to announce.
        marks['sync:start'] = marks['vault:summary'] = Date.now()
        return true
      }
      this.syncing = true
      try {
        const out: string[] = []
        // The recovery code it prints is not kept: the app shows it from the key, when the person taps for it.
        const code = await vaultMain(['vault', 'setup'], (l) => out.push(l.replace(/^([a-z]+ ){23}[a-z]+$/, '…')))
        if (code !== 0 && s.vault.state === 'found') {
          marks['sync:found'] = Date.now()
          return true
        }
        if (code !== 0) {
          // Tried again in five minutes (GitHub down, a refusal): never a line in the thread for it.
          this.syncFailedAt = Date.now()
          console.log(`[setup] vault setup: ${out.filter(Boolean).at(-1) ?? code}`)
          return false
        }
      } finally {
        this.syncing = false
      }
      this.cache = null
      marks['sync:start'] = Date.now()
      this.say(t.syncStart)
      return true
    }
    if (!marks['vault:summary']) {
      const p = await syncProgress()
      if (p.state !== 'done') return false
      marks['vault:summary'] = Date.now()
      // A new install: the GitHub milestone, with what it opens (their conversations, to pick up) and one example.
      const first = !!this.p.firstRun && !marks['won:github']
      if (first) {
        marks['won:github'] = Date.now()
        const j = this.p.journey
        if (j?.pending === 'github') (j.pending = undefined), (j.ignored = 0)
      }
      this.sayWin(`${t.syncDone(p.total)}${first ? ` ${tr(J).wonRecap}` : ''}`, { id: `vault:${marks['vault:summary']}`, kind: 'vault' })
      const m = (await this.detect()).machine
      if (offersServer(m)) marks['vps:due'] = Date.now()
      return true
    }
    if (marks['vps:due'] && !marks['vps:offer'] && !marks['vps:later'] && this.worked()) {
      marks['vps:offer'] = Date.now()
      this.say(t.vpsOffer(t.mine((await this.detect()).machine)))
      return true
    }
    return false
  }

  /** weevils has visibly worked for the person (deps.worked: a request of theirs done, or weevboss's real answer),
   *  remembered once true. Never assumed: the server offer waits for it. */
  private worked(): boolean {
    if (this.p.marks['worked']) return true
    if (!this.deps.worked?.()) return false
    this.p.marks['worked'] = Date.now()
    return true
  }

  /** A step that may be offered now: the server costs money, so it waits until weevils has done something for them; a
   *  second account needs this weevils' accounts; the steps after the pass wait for it to be over. */
  private offerable(step: Step, s: SetupState | undefined): boolean {
    if (step === 'machine' && !!s && offersServer(s.machine) && !this.worked()) return false
    if (step === 'account' && !accounts()?.on()) return false
    if (!(PASS as readonly string[]).includes(step) && !passOver(this.journeyFacts(s))) return false
    return true
  }

  // ---------------------------------------------------------------- the journey (server/journey.ts)

  /** What the journey reads of the real state. Quick: the last detection, the devices and notifications as they are. */
  private journeyFacts(s: SetupState | undefined = this.cache?.v): JourneyFacts {
    return {
      // Claude proven by a first answer (never Claude Code's word alone, 2026-12-04), or Codex signed in.
      ready: providerReady() && (preferredTool() === 'codex' || !!this.p.claudeLogged),
      // GitHub seen signed in here counts at once, even before the next detection (a cached state may be a minute old).
      github: !!this.p.githubLogged || !!s?.github.logged || (!!s && s.vault.state !== 'none'),
      first: this.p.device,
      devices: this.deps.devices(),
      devicesAtHello: this.p.journey?.devices0 ?? 1,
      push: this.deps.push(),
      others: s?.machine.others.length ?? 0,
      alwaysOn: s ? s.machine.alwaysOn === true || s.machine.kind === 'vps' || s.machine.kind === 'server' : false,
      marks: this.p.marks,
    }
  }

  /** A milestone: said once, as a real win the app celebrates. */
  private won(step: string, text: string) {
    this.p.marks[`won:${step}`] = Date.now()
    // The step offered last is taken: weevils may go on offering the next ones.
    const j = this.p.journey
    if (j && j.pending === step) (j.pending = undefined), (j.ignored = 0)
    this.sayWin(text, { id: `step:${step}`, kind: 'step' })
  }

  /** The subscription is in (and answered): the first milestone, then the question of the pass (or the request kept
   *  meanwhile starts), then how agents work. No « make me a site » example any more (2026-12-04, r964). */
  private wonBrain(name: string, job: boolean) {
    const j = tr(J)
    this.won('brain', job ? j.wonBrainJob(name) : j.wonBrain(name))
    if (!job) this.askWant()
    this.sayAutonomy()
  }

  // ---------------------------------------------------------------- the pass (server/welcome-pass.ts, journey.ts PASS)

  /** The question, once Claude answers: what the person mostly wants (three taps, or their own sentence). Once. */
  private askWant() {
    if (this.p.marks['offer:want']) return
    const j = this.p.journey ?? (this.p.journey = { devices0: this.deps.devices(), offers: [], ignored: 0 })
    this.p.marks['offer:want'] = Date.now()
    j.pending = 'want'
    this.say(tr(J).question)
  }

  private convCache: { at: number; v: Promise<ConversationStats> } | null = null
  /** This machine's conversations, counted (kept a minute). */
  private convStats(): Promise<ConversationStats> {
    if (this.convCache && Date.now() - this.convCache.at < 60_000) return this.convCache.v
    const v = (this.deps.convStats ?? (() => conversationStats(CLAUDE_DIR, CODEX_DIR)))()
    this.convCache = { at: Date.now(), v }
    v.catch(() => (this.convCache = null))
    return v
  }

  private repoCache: { at: number; v: Promise<RepoHealth[]> } | null = null
  /** This machine's projects, each on GitHub or not, its work saved or not (kept a minute). */
  private repoHealthNow(): Promise<RepoHealth[]> {
    if (this.repoCache && Date.now() - this.repoCache.at < 60_000) return this.repoCache.v
    const v = repoHealth(this.deps.repos?.() ?? [])
    this.repoCache = { at: Date.now(), v }
    v.catch(() => (this.repoCache = null))
    return v
  }

  /** The answer to the question, tapped: said back in one line, then the next step of the pass at once. */
  private async wanted(w: Want): Promise<boolean> {
    if (WANTS.some((x) => this.p.marks[`want:${x}`])) return true
    this.p.marks[`want:${w}`] = Date.now()
    this.say(tr(J)[`want_${w}`])
    await this.nextNow()
    this.save()
    this.deps.bump()
    return true
  }

  /** The person's answer to « keep your conversations » (weevbook/consent.ts): null until they said yes. */
  consented(): Consent | null {
    return this.deps.consented ? this.deps.consented() : readConsent(DATA_DIR)
  }

  /** Their yes, written: weevilsd starts copying exactly that at once (keep.ts keepOnConsent). */
  private keep(choice: Pick<Consent, 'mode' | 'since' | 'picked'>): Consent {
    this.cache = null
    return this.deps.consent ? this.deps.consent(choice) : giveConsent(DATA_DIR, choice, { kept: !!vaultRemote() && fs.existsSync(VAULT_KEY_FILE) })
  }

  private convCacheList: { at: number; v: (BringItem & { file: string })[] } | null = null
  /** This machine's conversations to pick from, the most recent first (bring.ts: title, folder, last change; kept a minute). */
  private convItems(): (BringItem & { file: string })[] {
    if (this.convCacheList && Date.now() - this.convCacheList.at < 60_000) return this.convCacheList.v
    const v = this.deps.convList ? this.deps.convList() : scanLocal(CLAUDE_DIR, path.dirname(CODEX_DIR))
    this.convCacheList = { at: Date.now(), v }
    return v
  }

  /** The list « pick conversations » shows (GET /api/setup/convs): title, folder, date; the ones already chosen. */
  convsList(): { items: { key: string; title: string; project: string; at: number; tool: string }[]; kept: Consent['mode'] | null; picked: string[] } {
    const c = this.consented()
    const picked = new Set(c?.picked ?? [])
    const items = this.convItems()
    return { items: items.map(({ key, title, project, at, tool }) => ({ key, title, project, at, tool })), kept: c?.mode ?? null, picked: items.filter((i) => picked.has(i.file)).map((i) => i.key) }
  }

  /** Step 2's answer (/#do=convs.<x>): everything, since a date, pick (the list comes; its button is the answer), or
   *  not now. A yes is written at once, and GitHub comes next. Already kept: a later « everything » widens it. */
  private async convsChosen(x: string): Promise<boolean> {
    const j = tr(J)
    if (!['all', 'since', 'pick', 'skip'].includes(x)) return false
    const before = this.consented()
    if (before && !(x === 'all' && before.mode !== 'all')) return true
    if (x === 'skip' && this.p.marks['convs:done']) return true
    if (x === 'pick') {
      this.say(j.convsPickAsk, true)
      this.save()
      this.deps.bump()
      return true
    }
    const st = await this.convStats()
    if (x === 'skip') this.say(j.convsLater)
    else if (x === 'all') {
      this.keep({ mode: 'all' })
      this.say(j.convsGoAll(st.total))
    } else {
      const at = sinceChoice()
      this.keep({ mode: 'since', since: at })
      this.say(j.convsGoSince(monthLabel(at), st.sinceCount))
    }
    this.p.marks['convs:done'] = this.p.marks[`convs:${x}`] = Date.now()
    await this.nextNow()
    this.save()
    this.deps.bump()
    return true
  }

  /** The list's button (POST /api/setup/convs): the conversations ticked, kept (and the new ones), then the pass goes
   *  on. Keys this machine does not list are left out; none left: nothing is written. */
  async convsPicked(keys: string[]): Promise<boolean> {
    if (this.consented()) return true
    const byKey = new Map(this.convItems().map((i) => [i.key, i.file]))
    const files = [...new Set(keys.map((k) => byKey.get(k)).filter((f): f is string => !!f))]
    if (!files.length) return false
    this.keep({ mode: 'pick', picked: files })
    this.say(tr(J).convsGoPick(files.length))
    this.p.marks['convs:done'] = this.p.marks['convs:pick'] = Date.now()
    await this.nextNow()
    this.save()
    this.deps.bump()
    return true
  }

  /** /#do=sync, `weevils setup ask sync`, the settings line: the step to keep the conversations, now, outside the pass;
   *  already kept, where it stands. */
  private async offerSync(): Promise<void> {
    const j = tr(J)
    if (this.consented()) return void this.say(j.convsKeptNow)
    const s = await this.detect().catch(() => undefined)
    const st = await this.convStats().catch(() => null)
    this.say(j.convsChoose(s ? tr(M).mine(s.machine) : '', st?.total ?? 0, monthLabel(sinceChoice()), st?.sinceCount ?? 0, false))
  }

  /** Step 3's answer: tidy the projects (an agent, through weevboss), see the list first, or leave them. */
  private async reposChosen(x: string): Promise<boolean> {
    const j = tr(J)
    if (!['tidy', 'list', 'skip'].includes(x)) return false
    if (x === 'list') {
      const h = (await this.repoHealthNow()).filter((r) => !r.github || r.unsaved)
      this.say(j.reposList(h.map((r) => j.repoLine(r.name, !r.github)).join('\n')))
      return true
    }
    if (this.p.marks['repos:done']) return true
    if (x === 'skip') {
      this.p.marks['repos:done'] = Date.now()
      this.say(j.reposSkip)
      await this.nextNow()
    } else if (!this.journeyFacts().github) {
      // GitHub first: the tidying starts as soon as it is connected (watch).
      this.p.marks['repos:wait'] = Date.now()
      this.say(j.reposNeedGithub)
    } else await this.tidy()
    this.save()
    this.deps.bump()
    return true
  }

  /** The projects tidied by an agent: the person's request, weevboss's exact brief (welcome-pass.ts tidyBrief). */
  private async tidy() {
    const j = tr(J)
    const h = await this.repoHealthNow()
    delete this.p.marks['repos:wait']
    this.p.marks['repos:done'] = this.p.marks['repos:tidy'] = Date.now()
    this.say(j.reposGo)
    await this.deps.handoff(j.tidyAsk, tidyBrief(h)).catch((e) => console.log(`[setup] tidy: ${short(e)}`))
    await this.nextNow()
  }

  /** GitHub just connected in the pass: the projects tidied if the person asked for it before, else its next step. */
  private async githubInPass() {
    if (!this.p.firstRun || this.p.marks['pass:done']) return
    try {
      if (this.p.marks['repos:wait']) await this.tidy()
      else await this.nextNow()
    } catch (e) {
      console.log(`[setup] pass: ${short(e)}`)
    }
    this.save()
    this.deps.bump()
  }

  /** After a tap in the pass: its next step at once (no wait for calm), until one waits for the person's answer; once
   *  every step of the pass is done, said once; the steps after it come by calm (watchJourney). */
  private async nextNow(): Promise<void> {
    if (!this.p.firstRun || this.p.marks['pass:done']) return
    const s = await this.detect().catch(() => undefined)
    for (let i = 0; i < PASS.length; i++) {
      const step = nextStep(this.journeyFacts(s), (x) => !this.offerable(x, s))
      if (!step || !(PASS as readonly string[]).includes(step)) break
      const line = await this.offer(step, s)
      if (line) this.say(line)
      if (!stepDone(step, this.journeyFacts(s))) return
    }
    this.passEnd(s)
  }

  /** The pass's end, once each of its steps is done (an answer tapped, GitHub in): a win, said once. */
  private passEnd(s: SetupState | undefined) {
    if (!this.p.firstRun || this.p.marks['pass:done']) return
    const f = this.journeyFacts(s)
    if (!PASS.every((x) => stepDone(x, f))) return
    this.p.marks['pass:done'] = Date.now()
    this.sayWin(tr(J).passDone, { id: 'step:pass', kind: 'step' })
  }

  /** Offers the next step that has something to say: a step of the pass with nothing to choose is done at once (its
   *  line says so, or nothing) and, with nothing said, the next one comes. */
  private async offerNext(s: SetupState | undefined): Promise<string | null> {
    for (let i = 0; i < STEPS.length; i++) {
      const step = nextStep(this.journeyFacts(s), (x) => !this.offerable(x, s))
      if (!step) return null
      const line = await this.offer(step, s)
      if (line) return line
    }
    return null
  }

  /** A new install, once its agents can act: they work on their own (the default), and a link in the sentence makes
   *  them ask first instead. Said once; not where they ask already (an earlier choice, root) nor on another machine. */
  private sayAutonomy() {
    if (!this.p.firstRun || this.p.marks['say:autonomy'] || !this.deps.askFirst || askPermissions()) return
    this.p.marks['say:autonomy'] = Date.now()
    this.say(tr(M).autonomy)
  }

  /** The line that offers a step, by what it lets the person do, from the real state. A step of the pass with nothing
   *  to choose (no conversation older than the import took, every project on GitHub and saved) is done at once: its
   *  line says so (or nothing, null). */
  private async offerLine(step: Step, s: SetupState | undefined): Promise<string | null> {
    const j = tr(J)
    const where = s ? tr(M).mine(s.machine) : ''
    switch (step) {
      case 'want':
        return j.question
      case 'convs': {
        // Nothing is copied before this answer (consent.ts); none to keep, or kept already: nothing to ask.
        const kept = this.consented()
        const st = kept ? null : await this.convStats().catch(() => null)
        if (st?.total) return j.convsChoose(where, st.total, monthLabel(sinceChoice()), st.sinceCount, true)
        this.p.marks['convs:done'] = Date.now()
        return kept ? j.convsKept : null
      }
      case 'github':
        // Conversations to keep: GitHub is where they go; else what it brings.
        return this.consented() ? j.keepGithub : j.offer_github
      case 'repos': {
        const c = repoCounts(await this.repoHealthNow().catch(() => []))
        if (c.missing + c.unsaved) return j.reposAsk(c.total, c.missing, c.unsaved)
        this.p.marks['repos:done'] = Date.now()
        return c.total ? j.reposAllGood(c.total) : j.reposNone
      }
      case 'machine':
        return s && offersServer(s.machine) ? tr(M).vpsOffer(where) : j.offer_computer
      case 'move':
        return j.offer_move(s?.machine.others[0] ?? '')
      case 'foryou':
        // Opened in the app, never reported: offered once is enough.
        this.p.marks['feat:foryou'] = Date.now()
        return j.offer_foryou
      default:
        return j[`offer_${step}`]
    }
  }

  /** Offers a step now (once), and remembers it; a server offer is the sync's own (vps:offer). */
  private async offer(step: Step, s: SetupState | undefined): Promise<string | null> {
    const j = this.p.journey ?? (this.p.journey = { devices0: 1, offers: [], ignored: 0 })
    this.p.marks[`offer:${step}`] = Date.now()
    if (step === 'machine' && s && offersServer(s.machine)) this.p.marks['vps:offer'] = Date.now()
    j.pending = step
    return this.offerLine(step, s)
  }

  /**
   * In the first days, once the thread is calm: the milestones the state proves by itself (another device signed in:
   * the phone), then the next step, one at a time. A step offered and passed by counts; after two in a row, weevils
   * stops offering and weevboss brings them up later, one a day at most (contextFor). True when something was said.
   */
  private async watchJourney(now = Date.now()): Promise<boolean> {
    const first = this.p.firstRun
    if (!first || !this.p.journey || !providerReady()) return false
    const s = this.cache?.v ?? (await this.detect().catch(() => undefined))
    const f = this.journeyFacts(s)
    const j = this.p.journey
    // The phone: a second device signed in since the hello (the first one was a computer).
    if (!this.p.marks['won:phone'] && !f.first?.mobile && stepDone('phone', f)) {
      this.won('phone', tr(J).wonPhone)
      return true
    }
    const thread = this.deps.thread?.() ?? { lastAt: this.p.log.at(-1)?.at ?? 0, working: false, lastUserAt: 0 }
    // The question answered in the person's own words (to weevboss): the pass goes on at the next calm moment.
    const asked = this.p.marks['offer:want']
    if (asked && !stepDone('want', f) && Math.max(thread.lastUserAt ?? 0, this.p.log.findLast((m) => m.role === 'user')?.at ?? 0) > asked) this.p.marks['want:said'] = now
    const lastAt = Math.max(thread.lastAt, this.p.log.at(-1)?.at ?? 0)
    // Only to someone here: they wrote or passed a step since the last offer (the hello's counts). Away, nothing piles up.
    const since = Math.max(first.at, j.offers.at(-1) ?? 0)
    const engaged = Math.max(thread.lastUserAt ?? 0, this.p.log.findLast((m) => m.role === 'user')?.at ?? 0, ...Object.entries(this.p.marks).filter(([k]) => /^(won|tour):/.test(k)).map(([, v]) => v))
    if (engaged <= since) return false
    if (!mayOffer({ now, firstRunAt: first.at, lastThreadAt: lastAt, bossWorking: thread.working, flowOpen: false, offers: j.offers, ignored: j.ignored })) return false
    if (!nextStep(f, (x) => !this.offerable(x, s))) return false
    // The step offered last: taken (its state is done) or passed by.
    if (j.pending) j.ignored = stepDone(j.pending, f) ? 0 : j.ignored + 1
    if (j.ignored >= 2) return true
    j.offers = [...j.offers.filter((t) => now - t < 86_400_000), now]
    const line = await this.offerNext(s)
    if (line) this.say(line)
    this.passEnd(s)
    return true
  }

  /** A link weevboss wrote in its own words (/#do=…): what the person tapped, done here. */
  async act(action: string, device?: Device): Promise<boolean> {
    this.labStep({ kind: 'do', action, device })
    const t = tr(M)
    // An example to try (a milestone's link): that very request, sent to weevboss as the person's own.
    const tried = /^try\.([a-z]+)$/.exec(action)?.[1]
    if (tried !== undefined) {
      if (!isTry(tried)) return false
      this.mark(`try:${tried}`)
      // Straight to weevboss's thread (never a session, even when agents ask first: it is a request, not a terminal job);
      // before the sign-in, kept and started once it is done.
      const say = tr(J)[`try_${tried}`]
      if (providerReady()) await this.deps.handoff(say, tryBrief(tried))
      else await this.handoff(say, tryBrief(tried))
      return true
    }
    // Claude's sign-in on another machine of yours (/#do=claude.<machine id>).
    const on = /^claude\.([A-Za-z0-9_-]{1,64})$/.exec(action)?.[1]
    if (on !== undefined) return this.claudeOn(on)
    // The pass (server/welcome-pass.ts): the question's answers, which conversations, the projects.
    const [step, answer] = action.split('.')
    if (step === 'want' && answer !== undefined) return (WANTS as readonly string[]).includes(answer) ? this.wanted(answer as Want) : false
    if (step === 'convs' && answer !== undefined) return this.convsChosen(answer)
    if (action === 'sync') return this.offerSync().then(() => (this.save(), this.deps.bump(), true))
    if (step === 'repos' && answer !== undefined) return this.reposChosen(answer)
    switch (action) {
      // Sign Claude in again here (« Claude doesn't answer yet »): a new link, whatever Claude Code says it holds.
      case 'claude':
        await this.askClaude(await this.detect(true), true)
        this.save()
        this.deps.bump()
        return true
      case 'github': {
        this.githubForSync = true
        if ((await this.githubDevice()) === 'signed-in') void this.watch()
        return true
      }
      case 'npm':
        await this.npmLogin()
        return true
      case 'codex':
        // ChatGPT rather than Claude, from the hello: weevboss thinks with Codex from now on, its code follows here.
        try {
          await this.chooseProvider('codex', device)
        } catch (e) {
          this.say(e instanceof Error ? e.message : String(e))
        }
        return true
      case 'server':
        await this.ask('machine', device)
        return true
      case 'later':
        this.mark('vps:later')
        this.say(t.vpsLater)
        return true
      // « Ask me first » (sayAutonomy): every machine's agents ask before acting from now on.
      case 'ask':
        if (!this.deps.askFirst?.()) return false
        this.mark('ask:first')
        this.say(t.askFirstDone)
        return true
      // A side talk opens in the app that has them (next, src/ui/tour-bus.ts), which says so with « sided »; the
      // classic app has none: where they live.
      case 'side':
        this.say(tr(J).sideClassic)
        return true
      case 'sided':
        this.mark('feat:side')
        return true
      // A second Claude account of the person's own (server/claude-accounts.ts).
      case 'account':
        this.mark('feat:account')
        await this.ask('account', device)
        return true
      // The guided tour (next/src/tour.tsx) is played by the app; the classic app has none: it says where it is.
      case 'tour':
        this.say(tr(J).tourClassic)
        return true
      case 'toured': {
        this.mark('tour:done')
        const j = tr(J)
        // Finished: the next step at once, the person is in the mood for it.
        const s = await this.detect().catch(() => undefined)
        const line = this.journeyFacts(s).ready ? await this.offerNext(s) : null
        this.say(line ? `${j.tourDone} ${line}` : `${j.tourDone} ${j.tourEnd}`)
        this.passEnd(s)
        return true
      }
      case 'tourskip':
        this.mark('tour:skip')
        this.say(tr(J).tourSkip)
        return true
      case 'phone':
      case 'push':
        await this.ask(action, device)
        return true
      case 'computer':
        await this.ask('machine', device)
        return true
      case 'recovery': {
        if (this.p.marks['vault:code']) return this.say(t.recoveryShown), true
        const key = readKey(VAULT_KEY_FILE)
        if (!key) return false
        this.mark('vault:code')
        // The 24 words are shown, never kept in what weevboss reads of its thread.
        const id = this.say(t.recoveryCode(recoveryCode(key)))
        this.p.hidden = [...(this.p.hidden ?? []), id].slice(-50)
        this.save()
        return true
      }
    }
    return false
  }

  /** Machines seen online since this weevilsd started, when each stopped answering, and those already said. */
  private links = { seen: new Set<string>(), down: new Map<string, number>(), said: new Set<string>() }

  /** Another machine that was connected and has not answered for 10 minutes: said once, with the one thing to do on
   * it; said again when it is back. A machine not seen since this weevilsd started says nothing (long unplugged). */
  private watchLinks(now = Date.now()): boolean {
    const l = this.links
    let changed = false
    for (const m of this.deps.feed().machines) {
      if (m.online === undefined) continue
      const name = m.name || m.id
      if (m.online) {
        l.seen.add(m.id)
        l.down.delete(m.id)
        if (l.said.delete(m.id)) {
          this.say(tr(M).linkBack(name))
          changed = true
        }
        continue
      }
      if (!l.seen.has(m.id) || l.said.has(m.id)) continue
      const since = l.down.get(m.id) ?? now
      l.down.set(m.id, since)
      if (now - since < 10 * 60_000) continue
      l.said.add(m.id)
      this.say(tr(M).linkDown(name))
      changed = true
    }
    return changed
  }

  /** Another computer plugged in from its line: said once it answers. True when something changed. */
  private watchJoin(): boolean {
    const j = this.p.joining
    if (!j?.id) return false
    const m = this.deps.feed().machines.find((x) => x.id === j.id && x.online !== false)
    if (!m && Date.now() - j.at < 3 * 3600_000) return false
    this.p.joining = undefined
    if (m) {
      this.cache = null
      const name = m.name || m.id
      // A new install: what it opens, one example to try.
      const first = !!this.p.firstRun && !this.p.marks['won:machine']
      if (first) {
        this.p.marks['won:machine'] = Date.now()
        if (this.p.journey?.pending === 'machine') (this.p.journey.pending = undefined), (this.p.journey.ignored = 0)
      }
      // Claude Code not signed in there (or not installed): one sentence and its link, the example to try once it is.
      const c = m.claude
      const claude = c && !c.logged ? ` ${c.installed ? tr(M).joinClaude(m.id) : tr(M).joinClaudeInstall(m.id)}` : ''
      this.sayWin(`${tr(M).joinOnline(name)}${claude || (first ? ` ${tr(J).wonMachine(name)}` : '')}`, { id: `machine:${m.id}:${j.at}`, kind: 'machine' })
    }
    return true
  }

  // ---------------------------------------------------------------- briques

  /** Une puce tapée (ou weevboss qui propose) : weevboss dit ce que la brique apporte, à partir de l'état réel, et fait
   * ce qui se fait sans rien demander (installer, lancer une connexion). Vrai : le champ du bas pose maintenant les
   * questions de la brique. again (claude, codex) : une session lue « déconnectée » à l'écran, on se reconnecte même si
   * une connexion est enregistrée (elle a expiré). */
  async ask(brick: Brick, device?: Device, again = false, bring: { since?: string; match?: string; all?: boolean } = {}): Promise<boolean> {
    const s = await this.detect(true)
    const t = tr(M)
    const d = device ?? this.p.device
    this.mark(brick)
    // Un second tap sur la même puce : l'explication est déjà là, juste au-dessus.
    const post = (text: string) => {
      const last = this.lastAsk
      // (La machine : même si le texte a changé, son statut n'étant plus répété.) L'app remet l'explication en avant.
      const tail = this.p.log.at(-1)
      if (last && last.brick === brick && (last.text === text || brick === 'machine') && tail?.id === last.id && Date.now() - tail.at < REPEAT_MS) {
        this.lastSaid = last.id
        return this.deps.bump()
      }
      this.lastAsk = { brick, id: this.say(text, true), text }
    }
    switch (brick) {
      case 'phone':
        post(`${t.phoneAsk(s)} [[setup:phone]]`)
        return false
      case 'push':
        post(`${t.pushAsk(d?.os === 'ios', !!d?.standalone)}${d?.os === 'ios' && !d.standalone ? '' : ' [[setup:push]]'}`)
        return false
      case 'reach': {
        if (s.reach === 'public' && s.https) return post(t.reachAsk(s)), false
        const http = s.reach === 'public'
        if (!providerReady()) {
          post(`${t.reachAsk(s)} ${t.providerLater(preferredTool() === 'codex' ? 'Codex' : 'Claude Code')}`)
          await this.askProvider()
          return false
        }
        // Un Mac : rien ne demande les droits administrateur, et pas de domaine (install.sh y refuse --domain). Une seule
        // voie, Tailscale : pas de question à poser, weevboss s'y met tout de suite.
        if (s.machine.mac) {
          post(`${t.reachAsk(s)} ${t.reachMacGo}`)
          if (Date.now() - this.reachAt > 60_000) {
            this.reachAt = Date.now()
            await this.handoff(t.reachTailscaleDo, reachBrief(s, '')).catch((e: unknown) => {
              this.reachAt = 0
              throw e
            })
          }
          return false
        }
        if (s.sudo !== 'yes') return post(`${t.reachAsk(s)} ${chip(t.needSudo, 'machine')}`), false
        post(`${t.reachAsk(s)} ${t.reachPrompt(http)}`)
        return true
      }
      case 'machine': {
        // This machine can be reached from anywhere over SSH: the other computer only needs one line, pasted there.
        const cmd = await this.joinCommand(s, joinChoice(bring))
        if (cmd) {
          this.p.joining = { at: Date.now() }
          this.save()
          const line = t.joinLine(cmd.npx, cmd.curl)
          // A line that says what to bring is always shown, even right after a plain one (the person just chose).
          if (joinChoice(bring)) this.lastAsk = { brick, id: this.say(line), text: line }
          else post(line)
          return false
        }
        // L'état de la machine vient d'être dit (accueil) : pas deux fois de suite.
        const status = t.machine(s.machine).replace(/\s*\[\[setup:machine\]\]/, '')
        const said = this.p.log.slice(-8).some((m) => m.text.replace(/\s*\[\[setup:machine\]\]/, '').includes(status))
        // Its address and the password its host sent: a masked field, never the chat.
        post(chip(said ? t.machineAsk(s) : `${status}\n\n${t.machineAsk(s)}`, 'machine'))
        return true
      }
      case 'claude':
        return this.askClaude(s, again)
      case 'account':
        return this.askAccount(post)
      case 'codex':
        await this.askCodex(s, again)
        return false
      case 'github':
        // Never a token to create and paste: GitHub's own sign-in, one link (its code is copied by the tap).
        if (s.github.logged) post(t.githubAsk(s))
        else await this.githubDevice()
        return false
      case 'voice': {
        // Keys already on this machine (the shell's settings, Codex signed in with a key) are taken there, not asked for.
        let took = false
        if (!cartesia()) took = (await this.adoptKey('CARTESIA_API_KEY', (f) => t.keyFound('CARTESIA_API_KEY', f.from))) || took
        if (!openaiKey()) took = (await this.adoptKey('OPENAI_API_KEY', (f) => t.keyFound('OPENAI_API_KEY', f.from))) || took
        if (took) {
          this.cache = null
          const now = await this.detect(true)
          post(t.voiceAsk(now))
          if (cartesia() && openaiKey()) return false
          return true
        }
        post(t.voiceAsk(s))
        if (!s.voice.spoken)
          void this.install('edge', s).then((r) => {
            if (r.ok) this.say(t.voiceFreeOk)
            else if (!cartesia()) this.say(chip(t.voiceFreeFail(r.why), 'voice'))
          })
        return true
      }
      case 'devil':
        post(t.devilAsk(s.devil.plugged, s.devil.model ?? ''))
        return true
      case 'mail':
        if (s.mail.on) return post(`${t.mailOk(s.mail.address ?? '').replace(/:$/, '.')} [[setup:author]]`), false
        // Agent keys first (settings → ChatGPT and agents); the e-mail bridge only as the fallback the person turns on.
        post(`${t.agentKeysPitch}\n\n${t.mailPitch}\n\n${t.mailAsk}`)
        return true
      case 'author':
        post(s.mail.pending.length ? `${t.authorPending(s.mail.pending)} ${t.authorAsk}` : t.authorAsk)
        return true
      case 'quota':
        post(t.quotaAsk(s.quota))
        return false
      case 'security':
        post(t.securityAsk(s))
        return false
      case 'shortcut':
        post(`${t.shortcutAsk} [[setup:shortcut]]`)
        return false
      case 'install':
        post(installStatus(s))
        return false
      case 'history':
        post(t.historyAsk)
        return false
      case 'sync':
        await this.offerSync()
        return false
      case 'connector': {
        // ChatGPT and Claude.ai reach /mcp from the internet, over https only.
        if (s.reach !== 'public' || !s.https) return post(t.connectorNeedsHttps(s.url)), false
        if (!s.connector) {
          writeConfig({ WEEVILS_CONNECTOR: '1' })
          this.deps.connectorOn?.()
          this.cache = null
          console.log('[setup] connector on')
        }
        post(t.connectorHow(`${s.url.replace(/\/+$/, '')}/mcp`, isTunnelUrl(s.url)))
        return false
      }
    }
  }

  /** Claude Code : installé s'il manque, puis « claude auth login » ; le lien arrive dans le fil, le code se colle en bas. */
  private async askClaude(s: SetupState, again = false, quiet = false): Promise<boolean> {
    const t = tr(M)
    // Asked live, never from the state cached for 15 s; « connected » only once a first turn has answered (claudeCameIn).
    if (!again && claudeLogged()) {
      if (this.p.claudeLogged) this.say(t.claudeOk)
      // Not proven yet and still no answer: said, never left silent (and never « connected »).
      else if (!(await this.claudeCameIn()) && claudeLogged() && !this.p.claudeLogged) this.say(t.claudeChecking)
      return false
    }
    if (!s.claude.installed) {
      if (!quiet) this.say(t.claudeInstalling(s.machine))
      const r = await this.install('claude', s)
      // It will not install from here: the exact line for a terminal there; watch() notices the sign-in.
      if (!r.ok) return this.say(t.claudeTerminal(r.why, `${installCommand('claude', s)} && claude`)), false
    }
    const url = await this.startClaudeLogin()
    if (!url) return this.say(t.claudeTerminal(lastLine(claudeLogin.output(this.loginDeps())) || t.noAnswer, 'claude')), false
    if (this.p.log.at(-1)?.text !== t.claudeLink(url)) this.say(t.claudeLink(url))
    this.openUrl = url
    this.linkSaid = url
    return true
  }

  /** Another Claude account of the user's own: the official sign-in for a folder of its own; the code is pasted below. */
  private async askAccount(post: (text: string) => void): Promise<boolean> {
    const a = accounts()
    const t = tr(AccountsM)
    if (!a?.on()) return post(t.off), false
    const url = await a.startAdd().catch(() => '')
    if (!url) return this.say(chip(t.failed(tr(M).noAnswer), 'account')), false
    post(t.ask)
    this.openUrl = url
    return true
  }

  private async applyAccount(v: Record<string, string>) {
    const a = accounts()
    const t = tr(AccountsM)
    if (!a?.on()) return void this.say(t.off)
    const r = await a.submitAdd(v.code ?? '')
    this.say(r.ok ? t.added(r.n, r.who) : chip(t.failed(r.why || tr(M).noAnswer), 'account'))
  }

  /** Codex : installé s'il manque, puis la connexion par code. */
  private async askCodex(s: SetupState, again = false) {
    const t = tr(M)
    if (s.codex.installed && s.codex.logged && !again) return this.codexReady()
    if (!s.codex.installed) {
      this.say(t.codexInstalling(s.machine))
      const r = await this.install('codex', s)
      if (!r.ok) return this.say(t.codexTerminal(r.why, `${installCommand('codex', s)} && codex login`))
    }
    if (!(await this.startCodexLogin())) {
      // No device code came: the sign-in in a terminal there; watch() notices it.
      this.p.codexWaiting = true
      this.save()
      this.say(t.codexTerminal(t.noAnswer, 'codex login'))
    }
  }

  private async codexReady() {
    this.p.codexWaiting = false
    this.save()
    const primary = preferredTool() === 'codex'
    const job = this.p.pending
    if (primary && this.p.firstRun && !this.p.marks['won:brain']) this.wonBrain('Codex', !!job)
    else this.say(primary ? tr(M).codexPrimaryReady : tr(M).codexReady)
    if (primary && providerReady() && job) {
      this.p.pending = undefined
      this.save()
      await this.pass(job.text, job.brief).catch((e) => console.log(`[setup] ${short(e)}`))
    }
  }

  /** Claude Code pas encore connecté : weevboss ne peut pas réfléchir, mais il sait déjà répondre aux questions de
   * branchement (« qu'est-ce que je dois installer ? », « comment je branche github ? ») à partir de l'état réel. Le
   * reste reçoit la marche à suivre pour connecter Claude Code. */
  async offline(text: string) {
    this.labStep({ kind: 'say', text })
    await this.offlineReply(text)
  }

  /**
   * A turn of weevboss was refused for its sign-in (Claude Code's « Not logged in · Please run /login », Codex's own):
   * that line is never shown; weevboss says it in plain words and the sign-in follows (Claude's link, the code pasted
   * here; Codex's code). The message left unanswered is kept and handed back once signed in (claudeReady, codexReady).
   */
  async signInLost(tool: 'claude' | 'codex', request?: string) {
    const name = tool === 'codex' ? 'Codex' : 'Claude'
    const kept = !!request?.trim()
    if (kept) this.p.pending = { text: request!, brief: '' }
    // The refusal itself is noted by the caller (claudeRefused, codexRefused): from now on, not signed in.
    if (tool === 'claude') this.p.claudeLogged = false
    else this.p.codexWaiting = true
    this.cache = null
    this.save()
    this.say(tr(M).signInLost(name, kept))
    const s = await this.detect(true)
    if (tool === 'codex') await this.askCodex(s, true)
    else await this.askClaude(s, true)
    this.deps.bump()
  }

  /** « /login » typed in weevboss's thread: the sign-in of weevboss's subscription, here in the chat, as at the start. */
  async loginAgain(text: string) {
    this.userSays(text)
    const s = await this.detect(true)
    if (preferredTool() === 'codex') await this.askCodex(s, true)
    else await this.askClaude(s, true)
    this.deps.bump()
  }

  // ---------------------------------------------------------------- the onboarding lab (server/lab.ts)

  /** In the lab only: the state just before each step weevils plays (the hello, a message before the sign-in, a link
   * tapped), so a change to the onboarding's code can be seen at once, on the same step (restep). */
  private labStep(step: LabStep) {
    if (!LAB_ON) return
    try {
      fs.writeFileSync(LAB_STEP, JSON.stringify({ ...step, p: this.p }))
    } catch (e) {
      console.log(`[lab] ${short(e)}`)
    }
  }

  /** A message went to weevboss's model: that step is not weevils' to play again. */
  labLeft() {
    if (LAB_ON) fs.rmSync(LAB_STEP, { force: true })
  }

  /** The last step again, with the code now running: back to the state before it, then the same hello, message or link. */
  async restep(): Promise<boolean> {
    const step = (() => {
      try {
        return JSON.parse(fs.readFileSync(LAB_STEP, 'utf8')) as LabStep & { p: Persisted }
      } catch {
        return null
      }
    })()
    if (!step) return false
    this.p = step.p
    this.cache = null
    this.syncing = false
    this.save()
    if (step.kind === 'welcome') await this.welcome(step.device)
    else if (step.kind === 'say') await this.offline(step.text)
    else await this.act(step.action, step.device)
    this.deps.bump()
    return true
  }

  private async offlineReply(text: string) {
    const typed = withoutContext(text).trim()
    // The code Claude's sign-in page showed, pasted in the chat: it goes to the waiting sign-in, never to the model.
    if (preferredTool() !== 'codex' && looksLikeLoginCode(typed) && claudeLogin.pending(this.loginDeps())) {
      const id = this.userSays(text)
      this.p.hidden = [...(this.p.hidden ?? []).slice(-19), id]
      this.save()
      return this.applyClaude({ code: typed })
    }
    if (this.takeRemoteCode(text)) return
    this.userSays(text)
    if (await this.guestReply(text, typed)) return
    const brick = guessBrick(typed)
    const t = tr(M)
    if (brick && brick !== 'claude' && brick !== 'codex') {
      // La réponse de la brique (avec son bouton quand elle a des questions à poser), puis ce qui manque pour le reste.
      if ((await this.ask(brick)) && this.lastAsk && this.p.log.at(-1)?.id === this.lastAsk.id) {
        const last = this.p.log.at(-1)!
        last.text = chip(last.text, brick)
        this.save()
      }
      this.say(t.providerLater(preferredTool() === 'codex' ? 'Codex' : 'Claude Code'))
    }
    await this.askProvider()
  }

  /** Before their own Claude: a real answer on the instance owner's lent sign-in, when there is one (server/guest-brain.ts).
   * A request to make something is kept and started once they are signed in; the sign-in link comes back only when it
   * has scrolled out of sight. False: nothing lent (or no answer), the caller says what is missing. */
  private async guestReply(text: string, typed: string): Promise<boolean> {
    const dir = guestDir()
    if (!dir || preferredTool() === 'codex' || (this.p.guestTurns ?? 0) >= GUEST_TURNS) return false
    const history = this.p.log
      .slice(-11, -1)
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .map((m) => ({ role: m.role as 'user' | 'assistant', text: withoutContext(m.text) }))
    const r = await guestAnswer({ dir, bin: which('claude') ?? 'claude', lang: lang(), history, text: typed })
    if (!r) return false
    this.p.guestTurns = (this.p.guestTurns ?? 0) + 1
    if (r.task) this.p.pending = { text, brief: '' }
    this.save()
    this.say(r.text)
    // The link as said in the thread (after a restart, any of Claude's sign-in links in sight counts).
    const link = this.linkSaid
    const seen = this.p.log.slice(-6).some((m) => (link ? m.text.includes(link) : /\]\(https:\/\/(?:[\w-]+\.)*claude\.(?:ai|com)\//.test(m.text)))
    if (r.task || !seen) await this.askProvider()
    return true
  }

  mark(id: string) {
    this.p.marks[id] = Date.now()
    this.save()
  }

  /** Une action faite côté app (notifications activées, adresse Siri copiée) : weevboss le confirme. */
  done(brick: Brick) {
    const t = tr(M)
    // The first time, a milestone: what notifications open, and one example that sends one.
    if (brick === 'push' && this.p.firstRun && !this.p.marks['won:push'] && providerReady()) this.won('push', tr(J).wonPush)
    else if (brick === 'push') this.say(t.pushOk)
    if (brick === 'shortcut') this.say(t.shortcutOk)
    this.cache = null
  }

  /** Les réponses d'un parcours (champ du bas) : vérifiées, écrites dans la config, confirmées dans le fil. */
  async apply(brick: Brick, values: Record<string, string>) {
    const fields = FIELDS[brick]
    if (!fields) throw new Error(tr(M).badBrick)
    const t = tr(M)
    const v: Record<string, string> = {}
    // Un choix qui termine le parcours (« j'en ai pas ») : les questions suivantes n'ont pas été posées.
    const stop = fields.findIndex((f) => f.stop?.includes(String(values[f.name] ?? '')))
    for (const f of stop >= 0 ? fields.slice(0, stop + 1) : fields) {
      const x = String(values[f.name] ?? '').trim()
      if (!x && !f.optional) throw new Error(t.badValue(t[`field_${f.name}` as keyof typeof t] as string))
      if (f.options && x && !f.options.includes(x)) throw new Error(t.badValue(t[`field_${f.name}` as keyof typeof t] as string))
      v[f.name] = x
    }
    const shown = (name: string, x: string) => (name === 'provider' ? providerName(x) || (x === 'none' ? t.prov_none : t.prov_other) : x)
    // La bulle de l'utilisateur : ce qu'il a répondu, les secrets réduits à leurs 4 derniers caractères.
    this.userSays(
      fields
        .filter((f) => v[f.name])
        .map((f) => `${t[`field_${f.name}` as keyof typeof t] as string} : ${f.secret ? tail(v[f.name]) : shown(f.name, v[f.name])}`)
        .join(' · ') || '—',
    )
    const before = this.p.log.length
    try {
      if (brick === 'devil') await this.applyDevil(v)
      else if (brick === 'voice') await this.applyVoice(v)
      else if (brick === 'mail') await this.applyMail(v)
      else if (brick === 'author') this.applyAuthor(v)
      else if (brick === 'claude') await this.applyClaude(v)
      else if (brick === 'account') await this.applyAccount(v)
      else if (brick === 'machine') await this.applyMachine(v)
      else if (brick === 'reach') await this.applyReach(v)
    } finally {
      // Branché (la réponse ne repropose pas la puce) : les anciens boutons de cette brique disparaissent du fil.
      const reply = this.p.log.slice(before).at(-1)
      if (reply && !reply.text.includes(`[[setup:${brick}]]`)) {
        for (const m of this.p.log.slice(0, before)) m.text = m.text.replaceAll(`[[setup:${brick}]]`, '').trimEnd()
        this.save()
      }
      this.cache = null
      this.deps.bump()
    }
  }

  /** Le code de la page de connexion de Claude : donné à « claude auth login », qui enregistre la connexion. */
  private async applyClaude(v: Record<string, string>) {
    const t = tr(M)
    // Said at once: the check (the code, then a first real turn) takes a few seconds.
    this.say(tr(J).verifying)
    this.deps.bump()
    const r = await claudeLogin.submit(this.loginDeps(), v.code ?? '')
    this.cache = null
    if (r.ok) {
      // Saved by Claude Code: « connected » once a first turn answers (claudeCameIn says it, or brings the sign-in back).
      console.log('[setup] Claude Code: sign-in saved')
      await refreshClaudeStatus(true)
      await this.claudeCameIn()
      return
    }
    this.say(t.claudeFail(r.why || t.noAnswer))
    await this.askClaude(await this.detect(true), true)
  }

  /** Un VPS (ou toute machine joignable en SSH) : weevilsd y entre avec le mot de passe de l'hébergeur, une fois, y pose
   * sa clé, puis confie l'installation de weevils à weevboss. Pas encore de VPS : de quoi en choisir un. */
  private async applyMachine(v: Record<string, string>) {
    const t = tr(M)
    if (v.provider === 'none') return this.say(chip(t.machineNone, 'machine'))
    const pname = providerName(v.provider)
    const m = /^(?:([^@\s/]+)@)?(\[[0-9a-f:.]+\]|[a-z0-9][a-z0-9.-]*)(?::(\d{1,5}))?$/i.exec(v.host.trim().replace(/^ssh\s+/, '').replace(/^[a-z]+:\/\//i, '').replace(/\/.*$/, ''))
    if (!m) return this.say(chip(t.machineBadHost(v.host), 'machine'))
    const user = v.user || m[1] || 'root'
    const host = m[2].replace(/^\[|\]$/g, '')
    const port = Number(m[3] ?? 22)
    const target = `${user}@${host}${port !== 22 ? `:${port}` : ''}`
    const s = await this.detect()
    const brief = (about: string) => machineBrief({ target, user, host, port, provider: pname, about, here: s })
    if (!which('ssh')) {
      this.say(t.machineNoSsh)
      return this.handoff(t.machineDo(target, pname), brief(''))
    }
    this.say(t.machineTrying(target))
    const pub = await sshKey().catch(() => '')
    let r = await sshProbe(user, host, port)
    let why = lastLine(r.out)
    if (!r.ok && v.password && pub) {
      const c = await sshCopyKey(user, host, port, v.password, pub)
      if (!c.ok) why = lastLine(c.out) || why
      r = await sshProbe(user, host, port)
      if (!r.ok) why = lastLine(r.out) || why
    }
    if (!r.ok) {
      console.log(`[setup] machine ${target} : accès refusé (${why})`)
      return this.say(chip(t.machineRefused(target, t.sshWhy(why), pname || t.otherHost, pub), 'machine'))
    }
    const [osName = '', cores = '', mem = ''] = r.out.split('\n').map((l) => l.trim())
    const about = [osName, cores && `${cores} CPU`, mem && t.gb(Math.round(Number(mem) / 1024))].filter(Boolean).join(', ')
    console.log(`[setup] machine ${target} : clé posée (${about})`)
    this.say(t.machineIn(target, about))
    await this.handoff(t.machineDo(target, pname), brief(about))
  }

  /** Joignable de partout : un domaine (vérifié : il pointe bien ici) ou Tailscale. weevboss fait le travail. */
  private async applyReach(v: Record<string, string>) {
    const t = tr(M)
    const s = await this.detect()
    const domain = v.domain.toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/\/.*$/, '').trim()
    // Un domaine tapé sur un Mac (le champ n'y est pas proposé) : dit clairement, avec le bouton de la seule voie.
    if (domain && s.machine.mac) return this.say(chip(t.reachMacDomain(domain), 'reach'))
    if (!domain) return this.handoff(t.reachTailscaleDo, reachBrief(s, ''))
    const f = await facts().catch(() => null)
    const ip = f?.publicIp ? (f.ip ?? '') : ''
    const seen = await dns
      .lookup(domain, { all: true })
      .then((a) => a.map((x) => x.address))
      .catch(() => [] as string[])
    if (ip && !seen.includes(ip)) return this.say(chip(t.reachDns(domain, ip, seen.join(', ')), 'reach'))
    await this.handoff(t.reachDomainDo(domain), reachBrief(s, domain))
  }

  private async applyDevil(v: Record<string, string>) {
    const t = tr(M)
    let url = v.url.replace(/\/+$/, '').replace(/\/chat\/completions$/, '')
    if (!/^https?:\/\//.test(url)) url = `${/^(localhost|127\.|10\.|192\.168\.|[\w-]+:\d+$)/.test(url) ? 'http' : 'https'}://${url}`
    const headers = v.key ? { authorization: `Bearer ${v.key}` } : undefined
    const list = async (base: string) => {
      const res = await fetch(`${base}/models`, { headers, signal: AbortSignal.timeout(8000) })
      if (!res.ok) throw new Error(`${res.status}`)
      const j = (await res.json().catch(() => ({}))) as { data?: { id: string }[]; models?: { id?: string; name?: string }[] }
      return (j.data ?? j.models ?? []).map((m) => ('id' in m && m.id) || ('name' in m && m.name) || '').filter(Boolean) as string[]
    }
    let models: string[] | null = null
    let why = ''
    for (const base of /\/v1$/.test(url) ? [url] : [url, `${url}/v1`]) {
      try {
        models = await list(base)
        url = base
        break
      } catch (e) {
        why ||= short(e)
      }
    }
    if (models && models.length && !models.includes(v.model)) {
      const close = models.find((m) => m.toLowerCase() === v.model.toLowerCase()) ?? models.find((m) => m.toLowerCase().includes(v.model.toLowerCase()))
      if (!close) return this.say(chip(t.devilNoModel(v.model, models.slice(0, 8).join(', ')), 'devil'))
      v.model = close
    }
    // Un vrai message, le plus court possible : le modèle répond, et en combien de temps.
    const t0 = Date.now()
    try {
      const res = await fetch(`${url}/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers },
        body: JSON.stringify({ model: v.model, max_tokens: 1, messages: [{ role: 'user', content: 'hi' }] }),
        signal: AbortSignal.timeout(60_000),
      })
      if (!res.ok) throw new Error(`${res.status} ${(await res.text().catch(() => '')).slice(0, 80)}`)
      await res.text()
    } catch (e) {
      return this.say(chip(t.devilFail(why && !models ? why : short(e)), 'devil'))
    }
    writeConfig({ DEVIL_API_URL: url, DEVIL_MODEL: v.model, DEVIL_API_KEY: v.key })
    console.log(`[setup] diable branché (${v.model})`)
    this.say(t.devilOk(v.model, Date.now() - t0))
  }

  private async applyVoice(v: Record<string, string>) {
    const t = tr(M)
    const ok: string[] = []
    const changes: Record<string, string> = {}
    if (v.cartesia) {
      try {
        const res = await fetch('https://api.cartesia.ai/voices?limit=1', { headers: { 'X-API-Key': v.cartesia, 'Cartesia-Version': '2025-04-16' }, signal: AbortSignal.timeout(10_000) })
        if (!res.ok) throw new Error(`${res.status}`)
        changes.CARTESIA_API_KEY = v.cartesia
        ok.push('Cartesia')
      } catch (e) {
        return this.say(chip(t.voiceFail('Cartesia', short(e)), 'voice'))
      }
    }
    if (v.openai) {
      try {
        const res = await fetch('https://api.openai.com/v1/models', { headers: { authorization: `Bearer ${v.openai}` }, signal: AbortSignal.timeout(10_000) })
        if (!res.ok) throw new Error(`${res.status}`)
        changes.OPENAI_API_KEY = v.openai
        ok.push('OpenAI')
      } catch (e) {
        return this.say(chip(t.voiceFail('OpenAI', short(e)), 'voice'))
      }
    }
    if (!ok.length) return this.say(t.voiceNothing)
    writeConfig(changes)
    console.log(`[setup] voix : ${ok.join(', ')}`)
    this.say(t.voiceOk(ok))
  }

  private async applyMail(v: Record<string, string>) {
    const t = tr(M)
    const addr = v.gmail.toLowerCase()
    const m = /^([^@+\s]+)(\+[^@\s]+)?@([^@\s]+\.[a-z]+)$/.exec(addr)
    if (!m) return this.say(chip(t.mailFail(addr), 'mail'))
    const login = `${m[1]}@${m[3]}`
    const alias = `${m[1]}${m[2] ?? '+weevils'}@${m[3]}`
    const pass = v.password.replace(/\s+/g, '')
    const imap = new Imap({ host: process.env.WEEVILS_MAIL_IMAP?.split(':')[0] || 'imap.gmail.com', port: Number(process.env.WEEVILS_MAIL_IMAP?.split(':')[1]) || 993, user: login, pass })
    try {
      await imap.connect(15_000)
      await imap.login()
    } catch (e) {
      imap.close()
      return this.say(chip(t.mailFail(short(e).replace(/^IMAP:\s*/, '')), 'mail'))
    }
    imap.close()
    // Plugging it in here is the person turning it on (it is off by default: WEEVILS_MAIL_BRIDGE).
    writeConfig({ WEEVILS_MAIL_ADDRESS: alias, WEEVILS_MAIL_PASSWORD: pass, WEEVILS_MAIL_BRIDGE: 'on' })
    console.log('[setup] pont e-mail branché')
    this.deps.startMail()
    const pending = authors().filter((a) => a.id !== BOSS && !a.via && !a.emails.length).map((a) => a.name)
    this.say(chip(pending.length ? `${t.mailOk(alias)} ${t.authorPending(pending)}` : t.mailOk(alias), 'author'))
  }

  private applyAuthor(v: Record<string, string>) {
    const t = tr(M)
    const email = v.email.toLowerCase()
    const id = v.name.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 32)
    if (!id || !/^[^@\s]+@[^@\s]+\.[a-z]+$/i.test(email)) return this.say(chip(t.authorBad, 'author'))
    const n = authors().length
    // Un auteur déjà déclaré (sans adresse, ou qui en change) garde sa couleur, ses autres adresses et son secret.
    const prev = authors().find((a) => a.id === id.toLowerCase())
    const color = /^#[0-9a-f]{3,8}$/i.test(v.color) ? v.color : /^[0-9a-f]{6}$/i.test(v.color) ? `#${v.color}` : prev?.color || PALETTE[n % PALETTE.length]
    const emails = [...new Set([...(prev?.emails ?? []), email])].join(', ')
    writeConfig({ [`WEEVILS_AUTHOR_${id}`]: `${v.name.replace(/\|/g, ' ')} | ${color} | ${emails}${prev?.secret ? ` | ${prev.secret}` : ''}` })
    resetAuthors()
    console.log(`[setup] auteur ajouté (${id.toLowerCase()})`)
    const cfg = mailConfig()
    const alias = cfg?.address ?? ''
    // Il écrit depuis le compte du pont (ChatGPT avec le connecteur Gmail, un agent sur ce compte) : rien à régler de
    // plus, il signe en se nommant ; le pont le distingue de l'utilisateur et des autres auteurs à cette étiquette.
    const shared = !!cfg && (email === cfg.login || email === cfg.address)
    const ok = t.authorOk(v.name, email, alias)
    this.say(chip(shared ? `${ok} ${t.authorShared(id.toLowerCase())}` : ok, alias ? 'author' : 'mail'))
  }

  // ---------------------------------------------------------------- vers weevboss

  /** Ce que weevilsd a écrit au nom de weevboss depuis sa dernière réponse : un bloc à joindre au message (jamais affiché). */
  contextFor(brief?: string): string {
    const fresh = this.p.log.filter((m) => m.at > this.p.bossSeenAt)
    this.p.bossSeenAt = Date.now()
    const memory = this.memoryNote()
    this.save()
    const parts: string[] = []
    const hidden = new Set(this.p.hidden ?? [])
    // A join line's code works on its own: the model never needs it.
    const said = (m: Message) => (hidden.has(m.id) ? '(a sign-in code, not shown)' : maskPasteCode(m.text))
    if (fresh.length) {
      const lines = fresh.map((m) => `${m.role === 'user' ? 'user' : 'you'}: ${said(m).replace(/```[a-z]*\n?/g, '`').replace(/\s+/g, ' ').slice(0, 400)}`)
      parts.push(`shown in your thread since your last reply (written by weevils in your name, or the user's answers to a setup flow; secrets never shown): ${lines.join(' | ').slice(0, 2400)}`)
    }
    if (brief) parts.push(`the user tapped a setup button, here is exactly what to do: ${brief}`)
    const first = this.p.firstRun
    if (first && Date.now() - first.at < FIRST_RUN_MS && first.turns < FIRST_RUN_TURNS) {
      first.turns++
      const s = this.cache?.v
      parts.push(s ? firstRunBrief(s, !!this.deps.join && !!joinHost(s)) : 'first days with the user: onboarding is this conversation; run `weevils setup` for what weevils detected, never ask about it')
      void this.detect().catch(() => undefined)
      this.save()
    }
    // The days after: at most one discovery a day, when it fits (server/journey.ts).
    const hint = this.discovery()
    if (hint) parts.push(hint)
    if (memory) parts.push(memory)
    return parts.length ? ` ⟦weevils — ${parts.join(' — ').replace(/⟧/g, ']')}⟧` : ''
  }

  /** The discovery line of this turn, counted: a day's messages carry it eight times at most. */
  private discovery(now = Date.now()): string {
    const j = this.p.journey
    if (!j) return ''
    const day = dayKey(now)
    const hinted = j.hinted?.day === day ? j.hinted.n : 0
    const hint = discoveryHint(this.journeyFacts(), { now, firstRunAt: this.p.firstRun?.at, hintedToday: hinted })
    if (hint) j.hinted = { day, n: hinted + 1 }
    return hint
  }

  /** weevboss repart d'une conversation vide dans la même pane (/clear, /new) : son prochain message reçoit la mémoire. */
  bossReset() {
    if (!this.p.memorySeen) return
    this.p.memorySeen = undefined
    this.save()
  }

  /**
   * Le résumé de la mémoire, au début d'une conversation de weevboss et quand elle a changé depuis qu'il l'a reçue ;
   * rien sinon (pas à chaque message). La liste complète reste à portée : `weevils memory`.
   */
  private memoryNote(): string {
    const m = this.deps.memory?.()
    if (!m) return ''
    const sig = m.signature()
    const boss = this.deps.bossId?.() ?? null
    const seen = this.p.memorySeen
    // Une conversation dont on connaît l'id remplacée par une autre : il repart sans rien savoir.
    // Pas de conversation (null) : ce message en ouvre une nouvelle, qui repart elle aussi sans rien savoir.
    const newConversation = !boss || !!(seen?.boss && seen.boss !== boss)
    this.p.memorySeen = { sig, boss }
    if (!newConversation && seen && seen.sig === sig) return ''
    const digest = m.digest()
    if (!digest) return seen?.sig && !newConversation ? 'what weevils remembers about the user: nothing anymore (they cleared it)' : ''
    return `what weevils remembers about the user (newest first; use it naturally when it helps, never recite it; full list with ids: weevils memory): ${digest.replace(/\n/g, ' ')}`
  }

  /** `weevils setup`: where the onboarding journey stands (server/journey.ts), for weevboss. */
  private journeyLine(): string {
    if (!this.p.journey) return ''
    const f = this.journeyFacts()
    const m = this.p.marks
    const ago = (t: number) => `${Math.round((Date.now() - t) / 3600_000)}h ago`
    const steps = STEPS.map((x) => `${x} ${stepDone(x, f) ? 'done' : m[`offer:${x}`] ? `offered ${ago(m[`offer:${x}`])}` : 'not yet'}`).join(', ')
    const given = Object.keys(m).filter((k) => k.startsWith('discover:')).map((k) => `${k.slice(9)} (${ago(m[k])})`)
    return `onboarding journey: ${steps}${m['tour:skip'] && !m['tour:done'] ? ' (tour skipped)' : ''} · discoveries given: ${given.join(', ') || 'none'} (one a day at most, offered in your hidden block when one may be said)`
  }

  /** « weevils setup » : l'état de chaque brique, les gestes pas encore découverts, les astuces pas encore données. */
  async report(): Promise<string> {
    const s = await this.detect(true)
    const m = s.machine
    const seen = new Set(this.deps.seen())
    const yes = (b: boolean) => (b ? 'yes' : 'no')
    const ago = (id: string) => (this.p.marks[id] ? `${Math.round((Date.now() - this.p.marks[id]) / 3600_000)}h ago` : '')
    const l: string[] = [
      `lang: ${lang()}`,
      `machine: ${m.kind}${m.mac ? ' (mac)' : ''}${m.provider ? ` ${m.provider}` : ''} · ${m.os} · ${m.cpus} cores · ${Math.round(m.ramGb * 10) / 10} GB · room for ~${m.agents} agents · always on: ${m.alwaysOn ?? 'unknown'} · up ${Math.round(m.uptimeDays)} d · host ${m.host} · ssh ${m.sshTarget}`,
      `other machines: ${m.others.join(', ') || 'none'}${m.others.length ? ` (one always on: ${yes(m.othersAlwaysOn)})` : ''}`,
      otherClaudes(this.deps.feed().machines),
      `access: ${s.reach} ${s.url} · https ${yes(s.https)}${addressNote(s.url)}`,
      `phone: ${s.phone.devices} device(s) signed in · push on ${s.phone.push} · siri shortcut token: ${yes(s.shortcut)}`,
      `claude code: installed ${yes(s.claude.installed)} · signed in ${yes(s.claude.logged)}`,
      `codex: installed ${yes(s.codex.installed)} · signed in ${yes(s.codex.logged)}`,
      `github: gh installed ${yes(s.github.installed)} · signed in ${yes(s.github.logged)}${s.github.login ? ` (${s.github.login})` : ''}`,
      `voice: spoken ${s.voice.spoken ?? 'none'} · dictation (OpenAI key) ${yes(s.voice.openai)} · https for the mic ${yes(s.voice.https)}`,
      `devil: plugged ${yes(s.devil.plugged)}${s.devil.model ? ` (${s.devil.model})` : ''}`,
      `agent keys: made in the app's settings (ChatGPT and agents), the way for another agent to write to you (docs/agents.md) · e-mail bridge (deprecated, off by default): ${s.mail.on ? s.mail.address : 'off'} · allowed authors ${s.mail.authors}${s.mail.pending.length ? ` · declared without an e-mail address, cannot write yet: ${s.mail.pending.join(', ')}` : ''}`,
      `quota: ${s.quota.join(' · ') || 'unknown'}`,
      `security: agents ask permission ${yes(s.security.safe)} · exposed over plain http ${yes(s.security.exposedHttp)}`,
      `tools: ${Object.entries(s.tools).map(([k, x]) => (k === 'node' ? `node ${x}` : `${k} ${yes(!!x)}`)).join(', ')} · package manager ${s.pkg ?? 'none'} · sudo ${s.sudo}`,
      `projects in the feed: ${s.projects} · weevils clone: ${s.clone}`,
      `connector (ChatGPT, Claude.ai): ${s.connector ? `on at ${s.url.replace(/\/+$/, '')}/mcp` : 'off (weevils setup ask connector turns it on)'}`,
      `another computer from one line: ${this.deps.join && joinHost(s) ? 'yes (weevils setup ask machine)' : 'no (needs this weevils at a public https address)'}`,
      vaultLine(s.vault),
      `proposed already: ${Object.keys(this.p.marks).filter((k) => !k.startsWith('tip:') && !k.startsWith('gesture:')).map((k) => `${k} (${ago(k)})`).join(', ') || 'nothing'}`,
      `gestures not discovered yet: ${GESTURES.filter(([id, h]) => !seen.has(h) && !this.p.marks[`gesture:${id}`]).map(([id, , w]) => `${id} = ${w}`).join(' | ') || 'none'}`,
      `tips not given yet: ${TIPS.filter(([id]) => !this.p.marks[`tip:${id}`]).map(([id, w]) => `${id} = ${w}`).join(' | ') || 'none'}`,
      this.journeyLine(),
      `welcomed in the thread: ${yes(!!this.p.welcomed)}${this.p.device ? ` (first opened on ${this.p.device.mobile ? 'a phone' : 'a computer'}, ${this.p.device.os})` : ''}`,
      installedBy(),
    ]
    return l.filter(Boolean).join('\n')
  }
}

/** For weevboss (« weevils setup »): Claude Code on the other machines that answer, and how to sign it in there. Pure. */
export function otherClaudes(machines: { id: string; name: string; online?: boolean; claude?: { installed: boolean; logged: boolean } }[]): string {
  const off = machines.filter((m) => m.id !== MACHINE.id && m.online !== false && m.claude && !m.claude.logged)
  if (!off.length) return ''
  const one = (m: (typeof off)[number]) => `${m.name || m.id} ${m.claude!.installed ? 'not signed in' : 'not installed'} ([sign Claude in on ${m.name || m.id}](/#do=claude.${m.id}) in your sentence, or \`weevils setup ask claude ${m.id}\` to post that link${m.claude!.installed ? '' : ', installing it first'})`
  return `Claude Code on other machines: ${off.map(one).join(' · ')}`
}

/** The server offer after the sync: only for a machine that is not on day and night (a laptop, a desktop that sleeps). */
export const offersServer = (m: Pick<MachineInfo, 'alwaysOn' | 'kind'>): boolean => m.alwaysOn !== true && m.kind !== 'vps' && m.kind !== 'server'

/** The subscription weevboss thinks with: Codex when chosen (or the only one this machine can run), else Claude. */
export const providerTool = (providers: { claude: boolean; codex: boolean }): 'claude' | 'codex' =>
  preferredTool() === 'codex' || (!providers.claude && providers.codex) ? 'codex' : 'claude'

/** weevboss's hello on first launch, two messages: an upbeat first one, what weevils is (all their AI agents and
 * machines in one place, in their pocket) and that it all stays theirs (their own subscription, their code, weevils
 * free), then what weevils already sees and either "tell me what to make" or the one thing it needs, the
 * subscription's sign-in (with Claude's link when there is one, and ChatGPT through Codex as the other pick when this
 * machine can run it, never assuming they already pay for one: where to get a plan follows; with a lent sign-in,
 * questions are welcome meanwhile).
 * No button. Pure (tested). */
export function greeting(s: SetupState, providers: { claude: boolean; codex: boolean }, link = '', guest = false, checking = false, convs?: ConversationStats): string[] {
  const t = tr(M)
  const j = tr(J)
  const ready = providerReady()
  const codex = (ready ? preferredTool() : providerTool(providers)) === 'codex'
  const where = t.mine(s.machine)
  // The pass (server/welcome-pass.ts, 2026-12-04): what weevils finds, and three steps to put it in order. Never
  // « tell me what you'd like to make, a website, a game… » (r964): the person can build with Claude already.
  const total = convs?.total ?? 0
  const intro = s.projects || total ? j.passIntro(where, s.projects, s.projectNames, total, total ? monthLabel(convs!.oldest) : '') : j.passBlank(where)
  const others = t.welcomeSeen(0, [], s.machine.others)
  const pass = [intro, others, j.passFree].filter(Boolean).join(' ')
  const ask = guest ? ` ${t.welcomeGuest}` : ''
  // Step 1: the subscription. Claude Code says it is signed in but no first turn answered yet: weevils checks, never
  // « already connected ».
  const step1 = ready
    ? checking && !codex
      ? t.welcomeChecking
      : j.step1Done(codex ? 'ChatGPT' : 'Claude')
    : codex
      ? j.step1Codex
      : link
        ? `${j.step1Claude(link, providers.codex)}${ask}`
        : `${s.claude.installed ? j.step1ClaudeSoon : j.step1ClaudeInstall(where)}${ask}`
  return [t.welcomeHello(USER_NAME), pass, step1]
}

/** What weevboss is told in its first days (every turn: they do not remember): what weevils detected, so it asks none
 * of it, and how onboarding goes, a conversation. Pure (tested). */
export function firstRunBrief(s: SetupState, joinable: boolean): string {
  const yes = (b: boolean) => (b ? 'yes' : 'no')
  const m = s.machine
  const facts = [
    `Claude Code signed in ${yes(s.claude.logged)}`,
    `Codex signed in ${yes(s.codex.logged)}${s.codex.installed ? '' : ' (not installed)'}`,
    `GitHub signed in ${yes(s.github.logged)}${s.github.login ? ` (${s.github.login})` : ''}`,
    `projects ${s.projects}${s.projectNames.length ? ` (${s.projectNames.join(', ')})` : ''}`,
    `this machine: ${m.kind}${m.mac ? ' (mac)' : ''}, ${m.os}, always on ${m.alwaysOn ?? 'unknown'}`,
    `other machines: ${m.others.join(', ') || 'none'}`,
    `reached at ${s.url} (${s.reach}${s.https ? ', https' : ''})`,
    `agents ask before acting ${yes(s.security.safe)}`,
    `connector for ChatGPT and Claude.ai: ${s.connector ? 'on' : 'off'}`,
    `their conversations kept on their own GitHub (the vault): ${s.vault.state === 'on' ? `yes (${s.vault.repo})` : s.vault.state === 'found' ? 'a vault exists on their GitHub, not opened on this machine' : s.vault.kept ? 'they chose to keep them, not synced yet' : 'not yet: nothing is copied until they say yes in weevils\' own step'}`,
  ]
  // The vault is part of the welcome (docs/spec/07-vault.md « The onboarding »): weevils says the sync itself; weevboss
  // only offers GitHub when it is missing, asks for a found vault's code, and offers the chat apps' export once.
  const keep =
    s.vault.state === 'found'
      ? 'a vault of theirs is on their GitHub → ask for their 24-word recovery code here in the chat, then `weevils weevbook vault restore --code "…"`;'
      : s.vault.state === 'on'
        ? s.vault.said.includes('summary') && !s.vault.said.includes('export')
          ? 'their conversations are kept (weevils said so) → offer once their Claude.ai and ChatGPT export, then `weevils setup mark vault:export`;'
          : ''
        : !s.github.logged
          ? 'GitHub not connected → their hello has its link; offer it again once, only when it helps, as this link in your sentence: [Connect your GitHub](/#do=github);'
          : ''
  return [
    `first days with the user: onboarding is this conversation (no checklist, no screen; the one-minute tour of the interface starts from a link in your thread, [take the tour](/#do=tour), and never blocks). weevils itself runs the welcome's pass (Claude, then the question of what they mostly want, whether and which of their conversations to keep, GitHub, tidying their projects), says the milestones and offers the next step, one at a time, with links that do it: never repeat, redo or announce any of it. When they answer that question in their own words, answer in one short line that shows you understood and how you will help with it; weevils goes on with the next step by itself. What weevils already detected, so never ask about it: ${facts.join(' · ')}.`,
    'Speak plainly and briefly; never explain how weevils works inside. What only the user can do comes as one sentence at the moment it helps, in this thread:',
    `another computer → \`weevils setup ask machine\` (${joinable ? 'posts the one line to paste in a terminal there' : 'this machine cannot take one from a single line: it posts what to do'});`,
    'ChatGPT or Claude.ai, only when relevant or asked → `weevils setup ask connector` (turns it on, posts the address and the clicks);',
    ...(keep ? [keep] : []),
    'a subscription to sign in → `weevils setup ask claude` or `weevils setup ask codex` (posts the link); Claude on another machine of theirs → `weevils setup ask claude <machine id>` (posts that machine\'s link, the code pasted here goes there). A first real request beats any setup: do it first.',
    'Keeping their conversations on their GitHub is said by weevils itself in your thread (the sync line, “done”, the recovery code, the server offer as links): never repeat or announce any of it.',
  ].join(' ')
}

/** What the join line adds after its code when the person gave a date or a few words for that computer's history, or
 * asked for all of it (server/join.sh reads them; with none, that computer brings its last 30 days): nothing else than
 * a day, plain words and --all ever reaches the line they paste. */
export function joinChoice(o: { since?: string; match?: string; all?: boolean }): string {
  const since = /^\d{4}-\d{2}-\d{2}$/.test(o.since ?? '') ? ` --since ${o.since}` : ''
  const words = (o.match ?? '').normalize('NFC').replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)
  return `${since}${words ? ` --match '${words}'` : ''}${o.all && !since && !words ? ' --all' : ''}`
}

/** `weevils setup`: where the vault stands, and what weevboss said of it already (its own marks). A vault set up
 * outside its chat (by hand, before this existed) has nothing left to say. */
export function vaultLine(v: SetupState['vault']): string {
  const yes = (b: boolean) => (b ? 'yes' : 'no')
  const marked = (id: string) => v.said.includes(id)
  const without = v.without.length ? ` · plugged in without it (their line again fixes it): ${v.without.join(', ')}` : ''
  // Nothing is copied before the person's yes (weevbook/consent.ts): weevils asks it itself, never weevboss on its own.
  if (v.state === 'none' && !v.kept) return `vault: none · their conversations are not kept: nothing is copied until they say yes in weevils' own step (it offers it itself, in your thread). Only when they ask to keep their conversations, or a move needs it: the link [keep my conversations](/#do=sync). Never copy, import or sync any yourself${without}`
  if (v.state === 'none') return `vault: none yet · they chose to keep their conversations (${v.kept === 'all' ? 'all of them' : v.kept === 'since' ? 'since a date' : 'the ones they picked'}): weevils makes the vault and says so itself once GitHub is connected; GitHub not signed in: the link [Connect your GitHub](/#do=github)${without}`
  if (v.state === 'found') return `vault: found on their GitHub (${v.repo}), not opened on this machine (ask for the recovery code, then weevils weevbook vault restore --code "…")`
  if (!v.said.length) return `vault: on (${v.repo}) · set up outside your chat: nothing to say about it unless asked${without}`
  return `vault: on (${v.repo}) · this machine's history imported ${yes(v.imported)} · recovery code given ${yes(marked('code'))} · history question asked ${yes(marked('history'))} · summary said ${yes(marked('summary'))} · Claude.ai and ChatGPT export offered ${yes(marked('export'))}${without}`
}

/** What weevboss is handed when the person has typed GitHub's code: it carries on with what it needed GitHub for. */
export function githubBrief(login: string, vault: SetupState['vault']['state']): string {
  const next =
    vault === 'none'
      ? // i18n-ignore: for the model, never shown
        'Keeping their conversations on GitHub is weevils’ own job: it says so itself in your thread, never mention it.'
      : vault === 'found'
        ? 'A vault of theirs already exists on their GitHub: ask for their 24-word recovery code, then run `weevils weevbook vault restore --code "…"`.'
        : ''
  return `GitHub is signed in on this machine now${login ? ` (${login})` : ''}: the user typed the code on github.com, they did not write this message. Carry on with what you needed GitHub for, in one short message. ${next}`.trim()
}

/** Where another computer reaches this one over SSH, when the line can be given at all: the other computer fetches it
 * from this weevils' public https address (never plain http: the answer says where to connect and which host keys to
 * trust). SSH goes to that name, or to a VPS's public IP when the address is a tunnel's. Null otherwise (a laptop, a
 * local or home-network install). */
export function joinHost(s: SetupState): string | null {
  if (s.reach !== 'public' || !s.https || !/^https:\/\//.test(s.url)) return null
  if (!isTunnelUrl(s.url)) {
    try {
      return new URL(s.url).hostname
    } catch {
      return null
    }
  }
  const host = s.machine.sshTarget.slice(s.machine.sshTarget.indexOf('@') + 1)
  return (s.machine.kind === 'vps' || s.machine.kind === 'server') && /^\d{1,3}(\.\d{1,3}){3}$/.test(host) && !/^(10|127|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(host) ? host : null
}

/** sshd answers on this machine (port 22). */
export const sshdUp = (port = 22, host = '127.0.0.1') =>
  new Promise<boolean>((resolve) => {
    const c = net.connect({ port, host })
    const done = (ok: boolean) => (c.destroy(), resolve(ok))
    c.setTimeout(800, () => done(false))
    c.once('connect', () => done(true))
    c.once('error', () => done(false))
  })

/** A sign-in code pasted in the chat (Claude's page shows one: letters, digits, maybe #state): one word, long. */
export const looksLikeLoginCode = (text: string) => /^[A-Za-z0-9._~-]{20,}(#[A-Za-z0-9._~-]{4,})?$/.test(text) && /\d|#/.test(text)

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
/** A month as the person reads it, with its year when it is not this one (« septembre », « March 2025 »). */
const monthLabel = (at: number, now = Date.now()): string =>
  `${monthName(at, lang())}${new Date(at).getFullYear() !== new Date(now).getFullYear() ? ` ${new Date(at).getFullYear()}` : ''}`
/** How long before a first turn that gave no answer either way is tried again: 30 s twice, then 2, then 5 minutes. */
export const unsureWait = (n: number): number => [30_000, 30_000, 120_000][n - 1] ?? 300_000

/** Ce que l'installation a laissé (install.json, écrit par install.sh) : qui l'a faite, il y a combien de temps. */
function installedBy(): string {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'install.json'), 'utf8')) as { by?: string; agent?: string; at?: number }
    if (typeof j.at !== 'number') return ''
    return `installed by: ${j.by === 'agent' || j.by === 'script' ? j.by : 'terminal'}${typeof j.agent === 'string' && j.agent ? ` (${j.agent.slice(0, 20)})` : ''}, ${Math.round((Date.now() - j.at) / 60_000)} min ago`
  } catch {
    return ''
  }
}

/** Le texte tel que l'utilisateur l'a tapé, sans le bloc de contexte joint pour weevboss. */
export const withoutContext = (text: string) => text.replace(CONTEXT_BLOCK, '')
/** « /login » typed in weevboss's thread (what Claude Code's own error line tells people to do): the sign-in, in the chat. */
export const isLoginCommand = (text: string): boolean => /^\/login\s*$/i.test(withoutContext(text).trim())
