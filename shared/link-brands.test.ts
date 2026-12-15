// A logo on every link (docs/LINKS.md): which brand a link goes to, the short name a raw address is shown with, and
// every brand's mark really there to draw.
import { describe, expect, it } from 'vitest'
import { brandOf, iconHost, isBareLabel, linkHost, shortLink } from './link-brands.ts'

describe('link brands', () => {
  it('knows a brand by its host or any host under it, the most specific first', () => {
    expect(brandOf(linkHost('https://hpanel.hostinger.com/domain/example.com/dns'))?.name).toBe('Hostinger')
    expect(brandOf(linkHost('https://www.github.com/acme/shop'))?.slug).toBe('github')
    expect(brandOf(linkHost('https://mail.google.com/mail/u/0'))?.slug).toBe('gmail')
    expect(brandOf(linkHost('https://myaccount.google.com/security'))?.slug).toBe('google')
    expect(brandOf(linkHost('https://dashboard.stripe.com/payments'))?.slug).toBe('stripe')
    expect(brandOf(linkHost('https://www.npmjs.com/settings/tokens'))?.slug).toBe('npm')
    expect(brandOf(linkHost('https://appleid.apple.com/account/manage'))?.slug).toBe('apple')
    expect(brandOf(linkHost('https://en.wikipedia.org/wiki/Weevil'))?.slug).toBe('wikipedia')
    // Not a brand: a host that only ends with a brand's letters, or one we don't know.
    expect(brandOf(linkHost('https://notgithub.com/x'))).toBeUndefined()
    expect(brandOf(linkHost('https://console.runpod.io/pods'))).toBeUndefined()
    expect(brandOf(undefined)).toBeUndefined()
  })

  it('shows a raw address as a clean short name, never https://, www., a query or an id', () => {
    expect(shortLink('https://github.com/acme/shop')).toBe('acme/shop')
    expect(shortLink('https://github.com/acme/shop/pull/12')).toBe('acme/shop #12')
    expect(shortLink('https://github.com/acme/shop/issues/7#issuecomment-1')).toBe('acme/shop #7')
    expect(shortLink('https://github.com/acme/shop/settings/access')).toBe('acme/shop › settings › access')
    expect(shortLink('https://github.com/acme/shop/blob/main/docs/LINKS.md')).toBe('acme/shop › LINKS.md')
    expect(shortLink('https://hpanel.hostinger.com/domain/example.com/dns')).toBe('Hostinger › example.com › dns')
    expect(shortLink('https://hpanel.hostinger.com')).toBe('Hostinger')
    expect(shortLink('https://www.example.org/')).toBe('example.org')
    expect(shortLink('https://shop.example.org/products/blue-chair?utm_source=x')).toBe('shop.example.org › products › blue chair')
    expect(shortLink('https://dashboard.stripe.com/payments/pi_3NabcdefGHIJKLMNOPqrstuv12')).toBe('Stripe › payments')
    expect(shortLink('exp://192.168.1.20:8081')).toBe('192.168.1.20:8081')
    expect(shortLink('https://example.org/' + 'a-very-long-part-of-a-path-that-goes-on'.repeat(3)).length).toBeLessThanOrEqual(48)
  })

  it('reads words that are only the address as bare', () => {
    expect(isBareLabel('https://github.com/acme/shop', 'https://github.com/acme/shop')).toBe(true)
    expect(isBareLabel('hpanel.hostinger.com', 'https://hpanel.hostinger.com')).toBe(true)
    expect(isBareLabel('www.example.org/', 'https://example.org')).toBe(true)
    expect(isBareLabel('open the DNS', 'https://hpanel.hostinger.com/domain/example.com/dns')).toBe(false)
  })

  it('fetches icons only for public names', () => {
    expect(iconHost('example.org')).toBe('example.org')
    expect(iconHost('Shop.Example.ORG.')).toBe('shop.example.org')
    for (const h of ['localhost', '127.0.0.1', '10.0.0.2', 'printer.local', 'nas.lan', 'box.internal', 'a..b', '-x.com', 'x', 'my.test', '[::1]']) expect(iconHost(h), h).toBeUndefined()
  })
})
