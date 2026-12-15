// What a link carries before its words (docs/LINKS.md, « A logo on every link », 2026-12-15): the mark of where it
// goes. A known site wears its own brand's mark (public/link-icons/<slug>.svg, from Simple Icons, CC0), drawn in the
// link's own colour so it reads in every theme; any other site wears its own icon, fetched once by weevils' server
// (server/link-icons.ts), never by the phone; a place in weevils wears weevils' mark. And a raw address written in a
// message is shown as a clean short name (« acme/shop #12 », « Hostinger › dns »), never the address itself.
// Shared by the app (src/ui/link-mark.tsx) and the pages weevils builds (server/pages.ts). No dependency.

export interface Brand {
  /** The file in public/link-icons (Simple Icons' slug). */
  slug: string
  /** How the brand writes its own name. */
  name: string
}

/** Host (and every host under it) → brand. The most specific host wins (« mail.google.com » before « google.com »). */
const BRANDS: Record<string, Brand> = {}
const add = (slug: string, name: string, hosts: string[]) => {
  for (const h of hosts) BRANDS[h] = { slug, name }
}
add('github', 'GitHub', ['github.com', 'github.io', 'githubusercontent.com', 'github.dev'])
add('gitlab', 'GitLab', ['gitlab.com'])
add('bitbucket', 'Bitbucket', ['bitbucket.org'])
add('google', 'Google', ['google.com', 'google.fr', 'google.co.uk', 'google.de', 'google.es', 'google.it', 'google.ca', 'g.co', 'goo.gl', 'withgoogle.com'])
add('gmail', 'Gmail', ['mail.google.com', 'gmail.com'])
add('googledrive', 'Google Drive', ['drive.google.com'])
add('googledocs', 'Google Docs', ['docs.google.com'])
add('googlecalendar', 'Google Calendar', ['calendar.google.com'])
add('googlecloud', 'Google Cloud', ['cloud.google.com', 'console.cloud.google.com'])
add('googleplay', 'Google Play', ['play.google.com'])
add('googlesearchconsole', 'Search Console', ['search.google.com'])
add('googleanalytics', 'Google Analytics', ['analytics.google.com'])
add('googlegemini', 'Gemini', ['gemini.google.com', 'aistudio.google.com'])
add('firebase', 'Firebase', ['firebase.google.com', 'firebase.com', 'web.app', 'firebaseapp.com'])
add('youtube', 'YouTube', ['youtube.com', 'youtu.be', 'studio.youtube.com'])
add('apple', 'Apple', ['apple.com', 'appleid.apple.com', 'developer.apple.com', 'appstoreconnect.apple.com'])
add('appstore', 'App Store', ['apps.apple.com'])
add('icloud', 'iCloud', ['icloud.com'])
add('stripe', 'Stripe', ['stripe.com', 'buy.stripe.com', 'checkout.stripe.com'])
add('paypal', 'PayPal', ['paypal.com', 'paypal.me'])
add('lemonsqueezy', 'Lemon Squeezy', ['lemonsqueezy.com'])
add('gumroad', 'Gumroad', ['gumroad.com'])
add('shopify', 'Shopify', ['shopify.com', 'myshopify.com'])
add('hostinger', 'Hostinger', ['hostinger.com', 'hostinger.fr', 'hostinger.co.uk', 'hostinger.de', 'hostinger.es', 'hostinger.in', 'hpanel.hostinger.com'])
add('ovh', 'OVHcloud', ['ovh.com', 'ovh.net', 'ovhcloud.com'])
add('hetzner', 'Hetzner', ['hetzner.com', 'hetzner.cloud', 'hetzner.de'])
add('contabo', 'Contabo', ['contabo.com'])
add('digitalocean', 'DigitalOcean', ['digitalocean.com'])
add('scaleway', 'Scaleway', ['scaleway.com'])
add('ionos', 'IONOS', ['ionos.com', 'ionos.fr', 'ionos.de', 'ionos.co.uk'])
add('namecheap', 'Namecheap', ['namecheap.com'])
add('godaddy', 'GoDaddy', ['godaddy.com'])
add('porkbun', 'Porkbun', ['porkbun.com'])
add('spaceship', 'Spaceship', ['spaceship.com'])
add('cloudflare', 'Cloudflare', ['cloudflare.com', 'dash.cloudflare.com', 'workers.dev', 'pages.dev'])
add('vercel', 'Vercel', ['vercel.com', 'vercel.app'])
add('netlify', 'Netlify', ['netlify.com', 'netlify.app'])
add('render', 'Render', ['render.com', 'onrender.com'])
add('railway', 'Railway', ['railway.app', 'railway.com'])
add('flydotio', 'Fly.io', ['fly.io', 'fly.dev'])
add('supabase', 'Supabase', ['supabase.com', 'supabase.co'])
add('docker', 'Docker', ['docker.com', 'hub.docker.com'])
add('tailscale', 'Tailscale', ['tailscale.com', 'login.tailscale.com', 'ts.net'])
add('letsencrypt', "Let's Encrypt", ['letsencrypt.org'])
add('npm', 'npm', ['npmjs.com', 'npmjs.org'])
add('pypi', 'PyPI', ['pypi.org'])
add('python', 'Python', ['python.org'])
add('nodedotjs', 'Node.js', ['nodejs.org'])
add('deno', 'Deno', ['deno.com', 'deno.land', 'deno.dev'])
add('homebrew', 'Homebrew', ['brew.sh'])
add('ubuntu', 'Ubuntu', ['ubuntu.com'])
add('debian', 'Debian', ['debian.org'])
add('expo', 'Expo', ['expo.dev', 'expo.io'])
add('sentry', 'Sentry', ['sentry.io'])
add('posthog', 'PostHog', ['posthog.com'])
add('resend', 'Resend', ['resend.com'])
add('anthropic', 'Anthropic', ['anthropic.com', 'console.anthropic.com', 'docs.anthropic.com'])
add('claude', 'Claude', ['claude.ai', 'claude.com'])
add('mistralai', 'Mistral', ['mistral.ai'])
add('perplexity', 'Perplexity', ['perplexity.ai'])
add('huggingface', 'Hugging Face', ['huggingface.co', 'hf.co'])
add('replicate', 'Replicate', ['replicate.com'])
add('elevenlabs', 'ElevenLabs', ['elevenlabs.io'])
add('openrouter', 'OpenRouter', ['openrouter.ai'])
add('cursor', 'Cursor', ['cursor.com', 'cursor.sh'])
add('notion', 'Notion', ['notion.so', 'notion.com', 'notion.site'])
add('linear', 'Linear', ['linear.app'])
add('figma', 'Figma', ['figma.com'])
add('trello', 'Trello', ['trello.com'])
add('airtable', 'Airtable', ['airtable.com'])
add('zapier', 'Zapier', ['zapier.com'])
add('n8n', 'n8n', ['n8n.io', 'n8n.cloud'])
add('calendly', 'Calendly', ['calendly.com'])
add('zoom', 'Zoom', ['zoom.us', 'zoom.com'])
add('dropbox', 'Dropbox', ['dropbox.com'])
add('discord', 'Discord', ['discord.com', 'discord.gg', 'discordapp.com'])
add('telegram', 'Telegram', ['telegram.org', 't.me'])
add('whatsapp', 'WhatsApp', ['whatsapp.com', 'wa.me'])
add('signal', 'Signal', ['signal.org', 'signal.me'])
add('x', 'X', ['x.com', 'twitter.com', 't.co'])
add('bluesky', 'Bluesky', ['bsky.app'])
add('instagram', 'Instagram', ['instagram.com'])
add('facebook', 'Facebook', ['facebook.com', 'fb.com', 'fb.me'])
add('tiktok', 'TikTok', ['tiktok.com'])
add('reddit', 'Reddit', ['reddit.com', 'redd.it'])
add('twitch', 'Twitch', ['twitch.tv'])
add('spotify', 'Spotify', ['spotify.com', 'open.spotify.com'])
add('producthunt', 'Product Hunt', ['producthunt.com'])
add('ycombinator', 'Hacker News', ['ycombinator.com', 'news.ycombinator.com'])
add('stackoverflow', 'Stack Overflow', ['stackoverflow.com'])
add('medium', 'Medium', ['medium.com'])
add('substack', 'Substack', ['substack.com'])
add('wikipedia', 'Wikipedia', ['wikipedia.org'])
add('wordpress', 'WordPress', ['wordpress.com', 'wordpress.org'])
add('webflow', 'Webflow', ['webflow.com', 'webflow.io'])
add('framer', 'Framer', ['framer.com', 'framer.website'])
add('squarespace', 'Squarespace', ['squarespace.com'])
add('wix', 'Wix', ['wix.com'])

/** Every brand's slug, once: each has its file in public/link-icons (shared/link-brands.test.ts checks). */
export const BRAND_SLUGS: string[] = [...new Set(Object.values(BRANDS).map((b) => b.slug))].sort()

/** The host a link goes to, lowercase, without « www. » or a final dot; undefined for anything but a web address. */
export function linkHost(href: string): string | undefined {
  try {
    const u = new URL(href)
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return undefined
    const h = u.hostname.toLowerCase().replace(/\.$/, '').replace(/^www\d?\./, '')
    return h || undefined
  } catch {
    return undefined
  }
}

/** The brand of a host (itself or a host above it: « hpanel.hostinger.com » → Hostinger, « en.wikipedia.org » → Wikipedia). */
export function brandOf(host: string | undefined): Brand | undefined {
  if (!host) return undefined
  const parts = host.toLowerCase().split('.')
  for (let i = 0; i < parts.length - 1; i++) {
    const b = BRANDS[parts.slice(i).join('.')]
    if (b) return b
  }
  return undefined
}

/** A host weevils' server may fetch an icon for: a public name (a dot, letters, digits, hyphens), never an IP address,
 *  « localhost » or a home network's name. The server checks where it really points before it fetches. */
export function iconHost(host: string | undefined): string | undefined {
  if (!host || host.length > 253) return undefined
  const h = host.toLowerCase().replace(/\.$/, '')
  if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/.test(h)) return undefined
  if (/(?:^|\.)(?:localhost|local|lan|home|internal|intranet|corp|invalid|test|example|onion|arpa)$/.test(h)) return undefined
  return h
}

// ---------------------------------------------------------------- a clean short name for a raw address

/** A path part that names nothing a person reads: an id, a hash, a long number, a file's kind. */
const NOISE = /^(?:[0-9a-f]{12,}|[0-9a-z_-]{24,}|\d{6,}|index\.html?|index|home|default|en|fr|en-us|fr-fr|u|0|1|2|app|#|dashboard|overview)$/i

const decode = (s: string) => {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

/** A path part as words: « api-keys » → « api keys », « tryweevils.com » kept, « Settings.aspx » → « Settings ». */
const words = (s: string) => decode(s).replace(/\.(?:html?|php|aspx?|jsp)$/i, '').replace(/[-_+]+/g, ' ').trim()

/** The site's own name: its brand (« Hostinger »), else its host (« example.org »). */
function siteName(host: string): string {
  return brandOf(host)?.name ?? host
}

/** GitHub addresses say what they are: « owner/repo », « owner/repo #12 », « owner/repo › settings › access ». */
function githubName(path: string[]): string | undefined {
  if (!path.length) return undefined
  const [owner, repo, kind, num, ...rest] = path
  if (!repo) return owner === 'settings' ? 'GitHub › settings' : owner
  const base = `${owner}/${repo.replace(/\.git$/, '')}`
  if (!kind) return base
  if ((kind === 'pull' || kind === 'issues') && num && /^\d+$/.test(num)) return `${base} #${num}`
  if (kind === 'commit' && num) return `${base} @ ${num.slice(0, 7)}`
  if ((kind === 'blob' || kind === 'tree') && rest.length) return `${base} › ${decode(rest[rest.length - 1])}`
  if (kind === 'releases' && num === 'tag' && rest[0]) return `${base} ${decode(rest[0])}`
  const tail = [kind, num, ...rest].filter((p) => p && !NOISE.test(p)).slice(-2).map(words)
  return tail.length ? `${base} › ${tail.join(' › ')}` : base
}

/** The words a raw address is shown with: the site's name, then what in it is meant (its last meaningful parts), at
 *  most about 48 characters. Never « https:// », « www. », a query string or an id. */
export function shortLink(href: string): string {
  let u: URL
  try {
    u = new URL(href)
  } catch {
    return href
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return href.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').slice(0, 48)
  const host = linkHost(href) ?? u.hostname
  const path = u.pathname.split('/').filter(Boolean)
  if (host === 'github.com') {
    const g = githubName(path)
    if (g) return clip(g)
  }
  const parts = path.filter((p) => !NOISE.test(p)).map(words).filter(Boolean)
  const name = siteName(host)
  if (!parts.length) return name
  // A brand's subdomain that names a product (« hpanel », « console ») says nothing more than the brand.
  const tail = parts.slice(-2).join(' › ')
  return clip(`${name} › ${tail}`)
}

function clip(s: string, max = 48): string {
  return s.length <= max ? s : `${s.slice(0, max - 1).trimEnd()}…`
}

/** Whether a link's words are only its address (« https://x.y/z », « x.y/z »): such words are shown as shortLink. */
export function isBareLabel(label: string, href: string): boolean {
  const norm = (s: string) => s.trim().replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').replace(/^www\./i, '').replace(/\/+$/, '').toLowerCase()
  return !label.trim() || norm(label) === norm(href)
}
