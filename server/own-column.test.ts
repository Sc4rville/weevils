// The person's own column: its name, its photo (their file, else their GitHub picture fetched here), and whether this
// install is weevils' author's (server/own-column.ts).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { AVATAR_MAX, avatarFile, isAuthor, ownName, refreshGithubAvatar } from './own-column.ts'

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wv-own-'))
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex')
const answer = (body: Buffer, type = 'image/png', status = 200) => async () => new Response(new Uint8Array(body), { status, headers: { 'content-type': type, 'content-length': String(body.length) } })

describe('the own column', () => {
  it('is named by its setting, else the person\'s name, never forced to a case', () => {
    expect(ownName({ WEEVILS_OWN_NAME: 'scarvils', WEEVILS_USER_NAME: 'Sam' })).toBe('scarvils')
    expect(ownName({ WEEVILS_USER_NAME: ' Sam ' })).toBe('Sam')
    expect(ownName({})).toBe(os.userInfo().username)
    expect(isAuthor({ WEEVILS_AUTHOR: '1' })).toBe(true)
    expect(isAuthor({})).toBe(false)
  })
  it('shows the person\'s own photo first', () => {
    const config = tmp(), data = tmp()
    expect(avatarFile({ config, data })).toBeNull()
    fs.writeFileSync(path.join(config, 'avatar.jpg'), PNG)
    expect(avatarFile({ config, data })).toEqual({ file: path.join(config, 'avatar.jpg'), type: 'image/jpeg' })
  })
  it('else fetches their GitHub picture once, keeps it, and does not ask again within a week', async () => {
    const config = tmp(), data = tmp()
    let asked = 0
    const fetch = (async (url: string) => { asked++; expect(url).toBe('https://github.com/sam-x.png?size=160'); return answer(PNG)() }) as unknown as typeof globalThis.fetch
    expect(await refreshGithubAvatar({ env: { WEEVILS_GH_OWNER: 'sam-x' }, config, data, fetch, now: 1000 })).toBe(true)
    expect(avatarFile({ config, data })).toEqual({ file: path.join(data, 'avatar-github.png'), type: 'image/png' })
    expect(await refreshGithubAvatar({ env: { WEEVILS_GH_OWNER: 'sam-x' }, config, data, fetch, now: 2000 })).toBe(false)
    expect(asked).toBe(1)
    // gh's login when no owner is set.
    expect(await refreshGithubAvatar({ env: {}, config, data, fetch: answer(PNG) as unknown as typeof globalThis.fetch, login: async () => 'other', now: 3000 })).toBe(true)
  })
  it('never keeps what is not a picture, too big, or for a login that could not be one; tries again a week later', async () => {
    const config = tmp(), data = tmp()
    const html = answer(Buffer.from('<html>'), 'text/html') as unknown as typeof fetch
    expect(await refreshGithubAvatar({ env: { WEEVILS_GH_OWNER: 'sam' }, config, data, fetch: html, now: 1 })).toBe(false)
    expect(avatarFile({ config, data })).toBeNull()
    const big = answer(Buffer.alloc(AVATAR_MAX + 1)) as unknown as typeof fetch
    expect(await refreshGithubAvatar({ env: { WEEVILS_GH_OWNER: 'sam' }, config, data, fetch: big, now: 2 })).toBe(false)
    let asked = 0
    const ok = (async () => { asked++; return answer(PNG)() }) as unknown as typeof fetch
    expect(await refreshGithubAvatar({ env: { WEEVILS_GH_OWNER: 'sam' }, config, data, fetch: ok, now: 3 })).toBe(false)
    expect(asked).toBe(0)
    expect(await refreshGithubAvatar({ env: { WEEVILS_GH_OWNER: 'sam' }, config, data, fetch: ok, now: 8 * 86_400_000 })).toBe(true)
    expect(await refreshGithubAvatar({ env: { WEEVILS_GH_OWNER: '../etc' }, config, data: tmp(), fetch: ok })).toBe(false)
    // Their own photo: GitHub is never asked.
    fs.writeFileSync(path.join(config, 'avatar.webp'), PNG)
    expect(await refreshGithubAvatar({ env: { WEEVILS_GH_OWNER: 'sam' }, config, data: tmp(), fetch: ok })).toBe(false)
    expect(asked).toBe(1)
  })
})
