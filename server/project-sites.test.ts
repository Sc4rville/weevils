import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, describe, expect, it } from 'vitest'
import type { Project } from '../shared/api.ts'
import type { Software } from '../shared/softwares.ts'
import { answersHtml, localSites, projectOf, publicAddress, runningSites } from './project-sites.ts'

const sw = (o: Partial<Software>): Software => ({ id: 'vps:x', name: 'x', machine: 'vps', repo: 'x', repos: ['x'], kind: 'web', run: 'running', tail: [], tailSource: 'log', progress: { phase: 1, percent: 0, reason: '', source: 'heuristic', at: 0 }, hosts: [], lastCommitAt: 0, lastActivityAt: 0, ...o })
const project = (o: Partial<Project>): Project => ({ id: 'p', name: 'p', kind: 'repo', repos: [], where: {}, lastActivityAt: 0, ...o })

const servers: http.Server[] = []
const serve = (handler: http.RequestListener) => new Promise<number>((resolve) => {
  const s = http.createServer(handler)
  servers.push(s)
  s.listen(0, '127.0.0.1', () => resolve((s.address() as AddressInfo).port))
})
afterAll(() => servers.forEach((s) => s.close()))

describe('running sites', () => {
  it('keeps running programs on a port whose page answers, never weevils’ own port', async () => {
    const asked: number[] = []
    const found = await localSites(
      [sw({ id: 'vps:dash', port: 3000 }), sw({ id: 'vps:api', port: 3001 }), sw({ id: 'vps:idle', port: 3002, run: 'idle' }), sw({ id: 'vps:self', port: 4179 }), sw({ id: 'vps:noport' })],
      [4179],
      async (p) => (asked.push(p), p === 3000),
    )
    expect(found.map((s) => s.id)).toEqual(['vps:dash'])
    expect(asked).toEqual([3000, 3001])
  })
  it('tells a page from an API by asking its root', async () => {
    const page = await serve((_q, r) => (r.writeHead(200, { 'content-type': 'text/html' }), r.end('<html></html>')))
    const api = await serve((_q, r) => (r.writeHead(200, { 'content-type': 'application/json' }), r.end('{}')))
    const login = await serve((_q, r) => (r.writeHead(302, { location: '/login' }), r.end()))
    expect(await answersHtml(page)).toBe(true)
    expect(await answersHtml(api)).toBe(false)
    expect(await answersHtml(login)).toBe(true)
  })
  it('ties a site to the project holding its repo on that machine', () => {
    const projects = [project({ id: 'other', repos: ['dash'], where: { dash: 'pc' } }), project({ id: 'trading', repos: ['dash', 'dash-wt'], where: { dash: 'vps' } })]
    expect(projectOf({ id: 'vps:dash', name: 'dash', machine: 'vps', port: 3000, repo: 'dash', repos: ['dash'] }, projects)).toBe('trading')
    expect(projectOf({ id: 'pc:dash', name: 'dash', machine: 'pc', port: 3000, repo: 'dash', repos: ['dash'] }, projects)).toBe('other')
    expect(projectOf({ id: 'vps:lone', name: 'lone', machine: 'vps', port: 3000, repo: 'lone', repos: ['lone'] }, projects)).toBeUndefined()
    const [s] = runningSites([{ id: 'vps:dash', name: 'dash', machine: 'vps', port: 3000, repo: 'dash', repos: ['dash'] }], projects, () => '/?__wv=k')
    expect(s).toEqual({ id: 'vps:dash', name: 'dash', machine: 'vps', port: 3000, projectId: 'trading', open: '/?__wv=k' })
  })
  it('carries a project’s real public site, the address a tap opens, never an app path or a local one', async () => {
    const found = await localSites(
      [sw({ id: 'vps:shop', port: 3000, url: 'https://shop.example.com' }), sw({ id: 'vps:page', port: 3001, url: '/p/page' }), sw({ id: 'vps:dev', port: 3002, url: 'http://127.0.0.1:3002' })],
      [],
      async () => true,
    )
    expect(found.map((s) => s.url)).toEqual(['https://shop.example.com/', undefined, undefined])
    const [s] = runningSites(found.slice(0, 1), [], () => '/?__wv=k')
    expect(s.url).toBe('https://shop.example.com/')
    expect(publicAddress('localhost:3000')).toBeUndefined()
    expect(publicAddress('http://localhost:3000')).toBeUndefined()
    expect(publicAddress(undefined)).toBeUndefined()
  })
})
