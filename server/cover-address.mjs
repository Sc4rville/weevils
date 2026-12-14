// Which addresses weevils may open by itself to take a picture of a post's page (server/cover.mjs, a headless browser
// on this machine). A post's words are written by agents and by mail: an address in them must never make this machine
// fetch its own network. Only http(s), only a host that resolves to public addresses; the one exception is weevils'
// own origin (its pages, on 127.0.0.1), named by the caller. The browser checks every request and every redirect with
// the same rule, so a public page cannot bounce the capture to a private one. An address of this machine itself is
// refused too, public or not: what its firewall hides from outside (a service bound to every interface) answers a
// request that comes from the machine.
import dns from 'node:dns/promises'
import net from 'node:net'
import os from 'node:os'

/** An IP literal no outside page should reach: loopback, private, link-local, carrier NAT, multicast, unspecified. */
export function privateIp(ip) {
  const raw = String(ip ?? '').toLowerCase().replace(/^\[|\]$/g, '').replace(/%.*$/, '')
  if (net.isIPv4(raw)) {
    const [a, b, c] = raw.split('.').map(Number)
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) || (a === 192 && b === 0 && c === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224
  }
  if (!net.isIPv6(raw)) return true // not an address at all: never trusted
  // An IPv4 address carried in IPv6 (::ffff:10.0.0.1, 64:ff9b::…, ::10.0.0.1) is judged as that IPv4 address.
  const dotted = /(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/.exec(raw)?.[1]
  const groups = expand(raw)
  if (!groups) return true
  const high = groups.slice(0, 5).every((g) => g === 0)
  if (high && (groups[5] === 0xffff || groups[5] === 0)) {
    if (groups[5] === 0 && groups[6] === 0 && groups[7] <= 1) return true // :: and ::1
    return privateIp(dotted ?? `${groups[6] >> 8}.${groups[6] & 255}.${groups[7] >> 8}.${groups[7] & 255}`)
  }
  if (groups[0] === 0x64 && groups[1] === 0xff9b) return privateIp(`${groups[6] >> 8}.${groups[6] & 255}.${groups[7] >> 8}.${groups[7] & 255}`)
  const first = groups[0]
  return (first & 0xfe00) === 0xfc00 || (first & 0xffc0) === 0xfe80 || (first & 0xff00) === 0xff00 || first === 0
}

/** The eight groups of an IPv6 address (its dotted tail folded into the last two), or null. */
function expand(ip) {
  let s = ip
  const v4 = /^(.*:)(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s)
  if (v4) s = `${v4[1]}${((+v4[2] << 8) | +v4[3]).toString(16)}:${((+v4[4] << 8) | +v4[5]).toString(16)}`
  const [head, tail, more] = s.split('::')
  if (more !== undefined) return null
  const a = head ? head.split(':') : [], b = tail !== undefined ? (tail ? tail.split(':') : []) : null
  const all = b === null ? a : [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b]
  if (all.length !== 8) return null
  const out = all.map((g) => parseInt(g, 16))
  return out.every((g) => Number.isInteger(g) && g >= 0 && g <= 0xffff) ? out : null
}

/** An address written one way: lower case, no brackets, no zone, an IPv4 carried in IPv6 as that IPv4. */
function plain(ip) {
  const raw = String(ip ?? '').toLowerCase().replace(/^\[|\]$/g, '').replace(/%.*$/, '')
  if (!net.isIPv6(raw)) return raw
  const g = expand(raw)
  if (!g) return raw
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) return `${g[6] >> 8}.${g[6] & 255}.${g[7] >> 8}.${g[7] & 255}`
  return g.map((x) => x.toString(16)).join(':')
}

/** The addresses this machine holds on its interfaces right now (read at each check: an interface comes and goes). */
const ownAddresses = () => Object.values(os.networkInterfaces()).flatMap((list) => (list ?? []).map((a) => a.address))

/** A name only this machine or its network answers to. */
const localName = (h) => h === 'localhost' || /\.(localhost|local|internal|lan|home\.arpa|test|invalid)$/.test(h) || (!h.includes('.') && !h.includes(':'))

const lookupAll = async (host) => (await dns.lookup(host, { all: true, verbatim: true })).map((a) => a.address)

/**
 * May the capture open this address? → { ok: true, own, ip? } or { ok: false, why }.
 * own: origins that are weevils itself (« http://127.0.0.1:4179 »): allowed although local, and told apart so the
 * caller signs the browser in for them only. lookup: host → its addresses; interfaces: this machine's own addresses
 * (both injected in tests).
 */
export async function allowedAddress(raw, { own = [], lookup = lookupAll, interfaces = ownAddresses } = {}) {
  let mine
  const here = (ip) => (mine ??= new Set(interfaces().map(plain))).has(plain(ip))
  let u
  try { u = new URL(String(raw)) } catch { return { ok: false, why: 'not an address' } }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return { ok: false, why: 'not http(s)' }
  if (u.username || u.password) return { ok: false, why: 'carries a sign-in' }
  if (own.includes(u.origin)) return { ok: true, own: true }
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '')
  if (!host) return { ok: false, why: 'no host' }
  if (net.isIP(host)) return privateIp(host) ? { ok: false, why: 'a private address' } : here(host) ? { ok: false, why: 'an address of this machine' } : { ok: true, own: false, ip: host }
  if (localName(host)) return { ok: false, why: 'a local name' }
  let ips
  try { ips = await lookup(host) } catch { return { ok: false, why: 'does not resolve' } }
  if (!Array.isArray(ips) || !ips.length) return { ok: false, why: 'does not resolve' }
  // Every address it resolves to: one private answer among public ones is how a name is turned against its reader.
  // ip: the address that was checked, for a caller that connects itself (it must not resolve the name again).
  if (ips.some((ip) => privateIp(ip))) return { ok: false, why: 'resolves to a private address' }
  return ips.some(here) ? { ok: false, why: 'resolves to an address of this machine' } : { ok: true, own: false, ip: ips[0] }
}
