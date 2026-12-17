// weevils' own skills (skills/<name>/SKILL.md): what every agent of a weevils machine does the weevils way, the first
// being weevils-pages, how a page is designed (docs/LINKS.md « Designed pages »). server/install.sh links them into
// the agents' folders at each install and update; the sessions' rule names the skill's file, for weevboss, whose
// Claude runs without skills. A skill whose description is too long, or whose file points at a missing one, is a
// skill the agent loads badly: checked here.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import LIVING_RESULTS from '../server/i18n/living-results.ts'

const repo = path.join(import.meta.dirname, '..')
const skillsDir = path.join(repo, 'skills')
const skills = fs.readdirSync(skillsDir).filter((d) => fs.existsSync(path.join(skillsDir, d, 'SKILL.md')))
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-skills-'))
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))

/** The front matter of a SKILL.md: name and description, each on one line. */
function front(text: string): Record<string, string> {
  const m = /^---\n([\s\S]*?)\n---\n/.exec(text)
  if (!m) return {}
  return Object.fromEntries(m[1].split('\n').map((l) => /^(\w[\w-]*):\s*(.*)$/.exec(l)).filter((x) => !!x).map((x) => [x[1], x[2]]))
}

describe('each skill', () => {
  it('has at least weevils-pages', () => expect(skills).toContain('weevils-pages'))

  for (const name of skills) {
    const dir = path.join(skillsDir, name)
    const text = fs.readFileSync(path.join(dir, 'SKILL.md'), 'utf8')

    it(`${name}: is named after its folder, with a description an agent can match a request against`, () => {
      const f = front(text)
      expect(f.name).toBe(name)
      expect(name).toMatch(/^[a-z0-9-]{1,64}$/)
      expect(f.description?.length ?? 0).toBeGreaterThan(80)
      expect(f.description!.length).toBeLessThanOrEqual(1024)
      expect(f.description).not.toMatch(/[<>]/)
    })

    it(`${name}: every file it points at is there`, () => {
      const files = [path.join(dir, 'SKILL.md'), ...fs.readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.md')).map((f) => path.join(dir, f))]
      for (const file of new Set(files)) {
        const md = fs.readFileSync(file, 'utf8')
        for (const [, target] of md.matchAll(/\]\(((?:\.\.?\/)?(?:references|kit|bank)?\/?[\w./-]+\.(?:md|css|js|html))\)/g)) {
          if (/^https?:/.test(target)) continue
          const from = path.dirname(file)
          const local = [path.resolve(from, target), path.resolve(dir, target)]
          expect(local.some((p) => fs.existsSync(p)), `${path.relative(repo, file)} → ${target}`).toBe(true)
        }
        for (const [, rel] of md.matchAll(/`((?:references|kit|bank)\/[\w.-]+)`/g)) {
          expect(fs.existsSync(path.join(dir, rel)), `${path.relative(repo, file)} → ${rel}`).toBe(true)
        }
      }
    })
  }
})

describe('weevils-pages', () => {
  const dir = path.join(skillsDir, 'weevils-pages')

  it('its starter page loads the kit beside it, and the kit stays small', () => {
    const starter = fs.readFileSync(path.join(dir, 'kit', 'starter.html'), 'utf8')
    expect(starter).toContain('base.css')
    expect(starter).toContain('page.js')
    for (const f of ['base.css', 'page.js']) expect(fs.statSync(path.join(dir, 'kit', f)).size).toBeLessThan(24_000)
  })

  it('its bank lists every reference file, each with real links', () => {
    const bank = path.join(dir, 'bank')
    const readme = fs.readFileSync(path.join(bank, 'README.md'), 'utf8')
    for (const f of fs.readdirSync(bank).filter((f) => f.endsWith('.md') && !['README.md', 'patterns-by-page.md'].includes(f))) {
      expect(readme, f).toContain(f)
      expect(fs.readFileSync(path.join(bank, f), 'utf8').match(/https:\/\/[^\s)]+/g)?.length ?? 0, f).toBeGreaterThan(20)
    }
  })

  it('every session is told to load it before building a page, by its file too (weevboss runs without skills)', () => {
    for (const lang of ['en', 'fr'] as const) expect(LIVING_RESULTS[lang].rule).toContain('~/.claude/skills/weevils-pages/SKILL.md')
  })
})

describe('server/install.sh links the skills into the agents’ folders', () => {
  const src = fs.readFileSync(path.join(repo, 'server', 'install.sh'), 'utf8')
  const block = /^# -+ weevils' own skills\n[\s\S]*?(?=^# -+ )/m.exec(src)?.[0] ?? ''

  function run(home: string, clone: string) {
    const r = spawnSync('bash', ['-c', `set -euo pipefail\nrepo=${JSON.stringify(clone)}\n${block}`], { env: { HOME: home, PATH: process.env.PATH }, encoding: 'utf8' })
    expect(r.status, r.stderr).toBe(0)
  }
  function clone(name: string, skillNames: string[]) {
    const c = path.join(tmp, name)
    for (const s of skillNames) {
      fs.mkdirSync(path.join(c, 'skills', s), { recursive: true })
      fs.writeFileSync(path.join(c, 'skills', s, 'SKILL.md'), `---\nname: ${s}\n---\n`)
    }
    fs.mkdirSync(path.join(c, 'skills', 'not-a-skill'), { recursive: true })
    return c
  }

  it('is there', () => expect(block).toContain('~/.claude/skills'))

  it('links each skill for Claude Code and Codex, leaves the person’s own alone, and drops a skill gone from the repo', () => {
    const home = path.join(tmp, 'home')
    const c = clone('clone', ['weevils-pages', 'old-skill'])
    fs.mkdirSync(path.join(home, '.claude', 'skills', 'mine'), { recursive: true })
    fs.mkdirSync(path.join(home, '.agents', 'skills', 'weevils-pages'), { recursive: true })
    run(home, c)
    expect(fs.readlinkSync(path.join(home, '.claude', 'skills', 'weevils-pages'))).toBe(path.join(c, 'skills', 'weevils-pages'))
    expect(fs.readlinkSync(path.join(home, '.claude', 'skills', 'old-skill'))).toBe(path.join(c, 'skills', 'old-skill'))
    expect(fs.existsSync(path.join(home, '.claude', 'skills', 'not-a-skill'))).toBe(false)
    expect(fs.lstatSync(path.join(home, '.agents', 'skills', 'weevils-pages')).isDirectory()).toBe(true)
    expect(fs.readlinkSync(path.join(home, '.agents', 'skills', 'old-skill'))).toBe(path.join(c, 'skills', 'old-skill'))
    expect(fs.lstatSync(path.join(home, '.claude', 'skills', 'mine')).isDirectory()).toBe(true)

    fs.rmSync(path.join(c, 'skills', 'old-skill'), { recursive: true })
    run(home, c)
    expect(fs.existsSync(path.join(home, '.claude', 'skills', 'weevils-pages'))).toBe(true)
    for (const d of ['.claude', '.agents']) expect(() => fs.lstatSync(path.join(home, d, 'skills', 'old-skill'))).toThrow()
  })

  it('a clone moved elsewhere takes its links along', () => {
    const home = path.join(tmp, 'home-moved')
    run(home, clone('first', ['weevils-pages']))
    const second = clone('second', ['weevils-pages'])
    run(home, second)
    expect(fs.readlinkSync(path.join(home, '.claude', 'skills', 'weevils-pages'))).toBe(path.join(second, 'skills', 'weevils-pages'))
  })
})
