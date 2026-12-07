import { describe, expect, it } from 'vitest'
import { MASK, maskSecrets, replaceSecrets, secretSpans } from './secrets.ts'

const found = (text: string) => secretSpans(text).map((s) => text.slice(s.start, s.end))
// Made-up keys, assembled here so no scanner takes the test for a leak.
const fake = { ant: ['sk', 'ant', 'api03', 'abcdefghijklmnopqrstuvwxyz0123'].join('-'), gh: 'gh' + 'p_' + 'abcdefghijklmnopqrstuvwxyz0123456789', aws: 'AK' + 'IA' + 'ABCDEFGHIJKLMNOP', pem: ['-----BEGIN RSA PRIVATE', 'KEY-----\nMIIabc\n-----END RSA PRIVATE', 'KEY-----'].join(' ') }

describe('secrets in what the app shows', () => {
  it('finds a password an agent printed, in the ways agents print one', () => {
    expect(found('Password: Tr4d3r!2026')).toEqual(['Tr4d3r!2026'])
    expect(found('**Password:** Tr4d3r!2026')).toEqual(['Tr4d3r!2026'])
    expect(found('- **Mot de passe :** `k9#Lm2pQ`')).toEqual(['k9#Lm2pQ'])
    expect(found('Le mot de passe est « soleil42 ».')).toEqual(['soleil42'])
    expect(found('Your password is "hunter2-xyz", keep it safe.')).toEqual(['hunter2-xyz'])
    expect(found('login: diego / pwd=Abc123def')).toEqual(['Abc123def'])
    expect(found('contraseña: Qwerty789.')).toEqual(['Qwerty789'])
  })

  it('finds keys and tokens whatever surrounds them', () => {
    expect(found(`use ${fake.ant} now`)).toEqual([fake.ant])
    expect(found(fake.gh)).toEqual([fake.gh])
    expect(found(`AWS ${fake.aws} here`)).toEqual([fake.aws])
    expect(found('Authorization: Bearer abcdefghijklmnop1234')).toEqual(['abcdefghijklmnop1234'])
    expect(found('postgres://app:S3cr3tPass@db.example.com/x')).toEqual(['S3cr3tPass'])
    expect(found(`API key: ${'a1b2c3d4' + 'e5f6g7h8i9'}`)).toEqual(['a1b2c3d4e5f6g7h8i9']) // public-guard:allow a made-up key
    expect(found(fake.pem)).toEqual([fake.pem])
  })

  it('leaves sentences about secrets alone', () => {
    for (const text of [
      'The password is required to sign in.',
      'Password: not set yet',
      'Use a strong password: at least 12 characters.',
      'The token: expires in a minute.',
      'API key: the one from your dashboard',
      'Mot de passe : celui de ton compte Google',
      'Your password protects the account.',
      'password: [redacted]',
      'TOKEN=$GITHUB_TOKEN',
      'token = process.env.TOKEN',
      'secret: ${SECRET}',
      'Password: Username: diego',
      'Ask me for the key: I will not print it',
      'A monkey: 12 bananas; keyboard: azerty',
      'Read core.ts, then the key file.',
    ]) expect(found(text), text).toEqual([])
  })

  it('never takes a marker the server left for a secret', () => {
    expect(found('Password: [[secret:abc123def4567890]]')).toEqual([])
  })

  it('swaps and masks, markers included', () => {
    expect(replaceSecrets('Password: Tr4d3r!2026 ok', () => '[x]')).toBe('Password: [x] ok')
    expect(maskSecrets('Password: Tr4d3r!2026 and [[secret:abcd1234]]')).toBe(`Password: ${MASK} and ${MASK}`)
    expect(maskSecrets('nothing here')).toBe('nothing here')
  })
})
