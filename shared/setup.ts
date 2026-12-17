import { withoutWinMarks } from './wins.ts'
import { GMAIL_APP_PASSWORD, keyPrefix, keySource } from './key-sources.ts'
// Accueil et branchements par weevboss : le contrat entre weevilsd (server/setup.ts) et l'app (src/ui/setup.tsx).
//
// weevboss accueille et guide dans son propre fil. Ses messages (ceux du modèle comme ceux que weevilsd écrit en son
// nom : accueil, confirmation d'un branchement) peuvent porter des puces « [[setup:<brique>]] » : l'app les retire du
// texte et les montre comme des boutons sous le message. Un tap lance le branchement : weevboss dit en une phrase ce que
// ça apporte (message généré à partir de l'état réel), puis le champ du bas pose les questions une par une. Les valeurs
// tapées vont droit au fichier de config de weevilsd (~/.config/weevils/env), jamais au modèle ni aux journaux.
//
// Jamais de commande à taper : ce qui s'installe, weevilsd l'installe lui-même (Claude Code, gh, la voix gratuite,
// Codex), les connexions passent par un lien (GitHub, npm, Codex ; pour Claude, un code collé en bas), une clé déjà
// sur la machine y est prise sans rien demander (shared/key-sources.ts), et le reste (domaine, Tailscale, une machine à
// installer) part chez weevboss, qui a un terminal.

/** Ce que weevboss sait détecter, conseiller et brancher. */
export const BRICKS = ['phone', 'push', 'reach', 'machine', 'claude', 'codex', 'github', 'voice', 'devil', 'mail', 'author', 'quota', 'security', 'shortcut', 'install', 'history', 'account', 'connector', 'sync'] as const
export type Brick = (typeof BRICKS)[number]
export const isBrick = (s: unknown): s is Brick => typeof s === 'string' && (BRICKS as readonly string[]).includes(s)

/** Une question du champ du bas, dans un parcours de branchement. */
export interface SetupField {
  name: string
  /** Masqué à la saisie, jamais réaffiché (le fil montre « •••• » et les 4 derniers caractères). */
  secret?: boolean
  /** Une réponse vide passe à la suite (modèle local sans clé…). */
  optional?: boolean
  /** Clavier adapté ; « choice » : des boutons à la place du champ. */
  kind?: 'url' | 'email' | 'text' | 'choice'
  /** Les réponses possibles d'un « choice ». */
  options?: string[]
  /** Réponses d'un « choice » qui terminent le parcours tout de suite (« j'en ai pas »). */
  stop?: string[]
  /** The provider's page that creates what is asked for (a key, an app password): a link next to the field. */
  link?: string
}

/** Les hébergeurs proposés pour brancher un VPS (« none » : pas encore de VPS, weevboss aide à en choisir un). */
export const PROVIDERS = ['hetzner', 'ovh', 'hostinger', 'scaleway', 'digitalocean', 'other', 'none'] as const

/** Les parcours qui se remplissent dans le champ du bas, question par question ; les réponses partent ensemble à la
 * fin (POST /api/setup/apply), weevilsd vérifie (connexion au modèle, à GitHub, à la boîte mail…) et répond dans le fil. */
export const FIELDS: Partial<Record<Brick, SetupField[]>> = {
  // Le code que la page de connexion de Claude affiche, à coller (weevilsd a lancé « claude auth login »).
  claude: [{ name: 'code', secret: true }],
  // Another Claude account of the user's own: the same official sign-in, run for a folder of its own (server/claude-accounts.ts).
  account: [{ name: 'code', secret: true }],
  machine: [
    { name: 'provider', kind: 'choice', options: [...PROVIDERS], stop: ['none'] },
    { name: 'host', kind: 'url' },
    { name: 'user', optional: true },
    { name: 'password', secret: true, optional: true },
  ],
  // Vide : Tailscale. Jamais posée sur un Mac (pas de domaine là-bas : weevboss part sur Tailscale dès le tap).
  reach: [{ name: 'domain', kind: 'url', optional: true }],
  devil: [
    { name: 'url', kind: 'url' },
    { name: 'model' },
    { name: 'key', secret: true, optional: true },
  ],
  // (Keys already on the machine are taken there first, server/setup.ts ask.)
  voice: [
    { name: 'cartesia', secret: true, optional: true, link: keySource('CARTESIA_API_KEY').create },
    { name: 'openai', secret: true, optional: true, link: keySource('OPENAI_API_KEY').create },
  ],
  // (GitHub has no field: its sign-in is a link, « weevils setup github ».)
  mail: [
    { name: 'gmail', kind: 'email' },
    { name: 'password', secret: true, link: GMAIL_APP_PASSWORD },
  ],
  author: [
    { name: 'name' },
    { name: 'email', kind: 'email' },
    { name: 'color', optional: true },
  ],
}

/** Ce qu'un tap sur la puce renvoie : le champ du bas s'ouvre-t-il (weevilsd a posté l'explication avant) ? */
export interface AskResult {
  ok: true
  flow: boolean
  /** Le message de weevboss qui répond (nouveau, ou le même déjà posté juste avant) : l'app l'amène sous les yeux. */
  said?: string
  /** The official sign-in page to open now, in the tab the tap prepared (Claude Code). */
  open?: string
}

/** POST /api/setup/key/ask: what weevils did for a secret an agent needs (shared/key-sources.ts). 'found': it was on
 * this machine, saved · 'link': a sign-in by link is in the thread · 'field': the masked field, the last resort. */
export interface KeyAsk {
  ok: true
  state: 'found' | 'link' | 'field'
  said?: string
}

/** POST /api/setup/apply : `said`, le dernier message posté (ou retrouvé) par le parcours, à mettre en avant. */
export interface ApplyResult {
  ok: true
  said?: string
}

/** Les seules clés que « weevils config set » peut écrire ; le reste du fichier de config ne bouge pas. */
export const SETUP_KEYS = ['DEVIL_API_URL', 'DEVIL_MODEL', 'DEVIL_API_KEY', 'OPENAI_API_KEY', 'CARTESIA_API_KEY', 'CARTESIA_VOICE_ID', 'WEEVILS_MAIL_ADDRESS', 'WEEVILS_MAIL_PASSWORD', 'WEEVILS_USER_NAME', 'WEEVILS_GH_OWNER', 'WEEVILS_AUTO_UPDATE', 'WEEVILS_UPDATE_MODE', 'WEEVILS_CHANNEL', 'WEEVILS_WEEVBOOK', 'WEEVILS_CONNECTOR', 'WEEVILS_THREADS', 'WEEVILS_BOSS_PROACTIVE', 'WEEVILS_SPEED_MODE', 'WEEVILS_SHIPPED_BRANCHES', 'WEEVILS_SHARE_DOWNLOADS', 'WEEVILS_LOOKS', 'WEEVILS_PLACEMENT', 'WEEVILS_GENTLE', 'WEEVILS_AUTHOR', 'WEEVILS_OWN_NAME', 'WEEVILS_SUGGESTIONS', 'WEEVILS_SUGGESTIONS_VARIANT', /* TEMPORARY: src/ui/next-shortcut.tsx */ 'WEEVILS_NEXT_URL'] as const
export type SetupKey = (typeof SETUP_KEYS)[number]
export const isSetupKey = (s: unknown): s is SetupKey => typeof s === 'string' && ((SETUP_KEYS as readonly string[]).includes(s) || /^WEEVILS_AUTHOR_[A-Z0-9_]{1,32}$/.test(s))
export const SECRET_KEYS: ReadonlySet<string> = new Set(['DEVIL_API_KEY', 'OPENAI_API_KEY', 'CARTESIA_API_KEY', 'WEEVILS_MAIL_PASSWORD'])

/** « [[setup:key:RUNPOD_API_KEY]] » : un agent demande un secret à l'utilisateur. Un champ masqué s'ouvre ; la valeur va
 * droit dans ~/.config/weevils/env, jamais dans le fil, le modèle ou les journaux. */
export const KEY_CHIP = /\[\[setup:key:([A-Z][A-Z0-9_]{1,63})\]\]/g
// « OPENAI_API_KEY » → the brand (« OpenAI ») and what it is, a key, a token or a secret (Spaceship's second half): never
// the raw variable name on screen.
const BRANDS: Record<string, string> = { OPENAI: 'OpenAI', GITHUB: 'GitHub', GH: 'GitHub', HF: 'Hugging Face', HUGGINGFACE: 'Hugging Face', ANTHROPIC: 'Anthropic', CARTESIA: 'Cartesia', ELEVENLABS: 'ElevenLabs', OPENROUTER: 'OpenRouter', GEMINI: 'Gemini', GOOGLE: 'Google', MISTRAL: 'Mistral', GROQ: 'Groq', DEEPSEEK: 'DeepSeek', REPLICATE: 'Replicate', STRIPE: 'Stripe', VERCEL: 'Vercel', CLOUDFLARE: 'Cloudflare', NPM: 'npm', RUNPOD: 'RunPod', FAL: 'fal', XAI: 'xAI', VAST: 'Vast.ai', HCLOUD: 'Hetzner', HETZNER: 'Hetzner', HOSTINGER: 'Hostinger', SPACESHIP: 'Spaceship' }
export type SecretNoun = 'key' | 'token' | 'secret'
export const secretBrand = (name: string): { brand: string; noun: SecretNoun } => {
  const noun: SecretNoun = /_API_SECRET$/.test(name) ? 'secret' : /_TOKEN$/.test(name) ? 'token' : 'key'
  const prefix = keyPrefix(name)
  const brand = BRANDS[prefix] ?? prefix.split('_').filter(Boolean).map((w) => BRANDS[w] ?? w[0] + w.slice(1).toLowerCase()).join(' ')
  return { brand, noun }
}

/** Seulement des clés, des jetons et des secrets d'API (…_API_KEY, …_TOKEN, …_API_SECRET), jamais un réglage de weevils lui-même. */
export const isSecretName = (s: unknown): s is string => typeof s === 'string' && s.length <= 64 && /^[A-Z][A-Z0-9_]*_(API_KEY|API_SECRET|TOKEN)$/.test(s) && !s.startsWith('WEEVILS_')

/** L'appareil d'où l'app est ouverte : l'accueil s'y adapte (QR sur ordinateur, écran d'accueil sur téléphone). */
export interface Device {
  os: 'ios' | 'android' | 'mac' | 'windows' | 'linux' | 'other'
  mobile: boolean
  /** Ouverte depuis l'écran d'accueil (mode app). */
  standalone: boolean
}

/** « [[setup:devil]] » : une puce de branchement dans un message de weevboss. */
export const CHIP = /\[\[setup:([a-z]+)\]\]/g

/** Le texte sans ses puces (pour l'afficher, le lire à voix haute ou le résumer), et les briques qu'elles désignent. */
export function splitChips(text: string): { text: string; chips: Brick[] } {
  const chips: Brick[] = []
  text = withoutWinMarks(text)
  const clean = text.replace(CHIP, (_m, b: string) => {
    if (isBrick(b) && !chips.includes(b)) chips.push(b)
    return ''
  })
  return { text: chips.length ? clean.replace(/[ \t]+\n/g, '\n').replace(/[ \t]{2,}/g, ' ').trim() : text, chips }
}

/** Le texte tel que l'app l'affiche : chaque puce reste à sa place dans la phrase (l'app en fait un bouton, ou son libellé
 * sur un message plus ancien), sauf le QR du téléphone, montré sous le message. Les briques désignées, comme splitChips. */
export function chipsInPlace(text: string): { text: string; chips: Brick[] } {
  const { chips } = splitChips(text)
  if (!chips.length) return { text, chips }
  // The phone's QR and the lists of conversations (to bring, to keep) are not buttons: they show under the message.
  const clean = text.replace(CHIP, (m, b: string) => (isBrick(b) && b !== 'phone' && b !== 'history' && b !== 'sync' ? m : ''))
  return { text: clean.replace(/[ \t]+\n/g, '\n').replace(/[ \t]{2,}/g, ' ').trim(), chips }
}

/** Le bloc de contexte ajouté à un message envoyé à weevboss (ce que weevilsd a écrit en son nom) : jamais affiché. */
export const CONTEXT_BLOCK = /\s*⟦weevils[^⟧]*⟧\s*$/

/** The examples to try (server/onboarding.ts): the onboarding's last line offers one; its link /#do=try.<id> sends that
 *  request to weevboss as the person's own. Older threads carry the others: they still work. */
export const TRIES = ['notes', 'recap', 'status', 'ping', 'machine', 'asks', 'morning', 'move'] as const
export type Try = (typeof TRIES)[number]
