// Prompts des agents en FR/EN : gabarits de weevboss présents dans les deux langues, clés JSON des prompts français inchangées.
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import Classify from './i18n/classify.ts'
import Github from './i18n/github.ts'
import Titles from './i18n/titles.ts'
import { bossGuides } from './boss-turns.ts'

// What weevboss can read: its core instructions, and its guides opened when their topic comes up (17 Dec).
const core = (l: string) => fs.readFileSync(path.join(import.meta.dirname, `orchestrator.${l}.md`), 'utf8')
const all = (l: string) => [core(l), ...bossGuides(l).map(([, f]) => fs.readFileSync(f, 'utf8'))].join('\n\n')

describe('prompts FR/EN', () => {
  it('weevboss a un gabarit par langue, avec les mêmes emplacements', () => {
    for (const l of ['fr', 'en']) {
      const md = all(l)
      expect(core(l)).toContain('{{user}}')
      expect(core(l)).toContain('{{owner}}')
      expect(md).toContain('{{user}}')
      expect(md).toContain('{{owner}}')
      expect(md).toContain('weevils send')
      // « pour toi » : les deux verbes, dans la liste des commandes et dans la consigne
      for (const verb of ['weevils post "', 'weevils show <']) expect(md.split(verb).length, `${l} ${verb}`).toBeGreaterThan(2)
    }
  })

  // 17 Dec: a phone picture of the live app took 5 minutes through a session, seconds by weevboss itself.
  it('weevboss takes a quick capture of the live app itself, never through a session', () => {
    for (const l of ['fr', 'en']) {
      const md = fs.readFileSync(path.join(import.meta.dirname, `orchestrator.${l}.md`), 'utf8')
      expect(md, l).toMatch(/`weevils capture <[^`]*--frame\]`, (then|puis) `weevils show`/)
    }
  })

  // docs/spec/07-vault.md: keeping the person's conversations on their own GitHub is part of the welcome, and it is
  // only talk. Both templates carry the same steps, the commands weevboss runs itself, and the spec's own sentences.
  it('weevboss learns the vault in both languages: weevils says the sync itself; what is left to it, when asked, is the GitHub link, a found vault, another computer, the export', () => {
    const md = all
    for (const l of ['fr', 'en']) {
      for (const x of [
        '(/#do=github)', '`weevils setup ask machine`', '`--since 2026-10-01`', '`--match "',
        'Claude.ai', 'ChatGPT', '`weevils setup mark vault:export`',
        '`vault: found`', '`weevils weevbook vault restore --code "',
      ]) expect(md(l), `${l}: ${x}`).toContain(x)
      // weevboss no longer makes the vault: weevils does, and says so.
      expect(md(l)).not.toContain('`weevils weevbook vault setup`')
      // The onboarding happens once (2026-12-04): no server offer, no « later », no journey or discovery a day.
      expect(md(l)).not.toMatch(/\(\/#do=later\)|\(\/#do=server\)|discover:<id>/)
      // By talking only: its own paragraph shows no chip, and names nothing weevboss could not run when agents ask
      // before acting (weevils commands only).
      const bullet = /\n- \*\*(?:Their conversations|Ses conversations)[\s\S]*?(?=\n- \*\*)/.exec(md(l))?.[0] ?? ''
      expect(bullet.length).toBeGreaterThan(1500)
      expect(bullet).not.toMatch(/\[\[setup:/)
      for (const cmd of bullet.match(/`[^`]+`/g) ?? []) if (/^`[a-z]+ /.test(cmd)) expect(cmd, `${l}: ${cmd}`).toMatch(/^`weevils (setup|weevbook)[ `]/)
    }
    expect(md('en')).toContain('never write the recovery code')
    expect(md('fr')).toContain('n\'écris jamais le code de secours')
    // The spec says the onboarding as built, in the owner's words.
    const spec = fs.readFileSync(path.join(import.meta.dirname, '../docs/spec/07-vault.md'), 'utf8').replace(/\s+/g, ' ')
    expect(spec).toContain('GitHub is connected ✓ I\'m putting your conversations safely on it, encrypted: you pick them up from any machine, even if you change subscription.')
    expect(spec).toContain('Nothing after it (2026-12-04: the onboarding happens once, at first launch): no server offer')
    expect(spec).not.toContain('[remind you later](/#do=later)')
  })

  it('les prompts français gardent leurs clés, les anglais demandent l’anglais', () => {
    expect(Object.keys(JSON.parse(Titles.fr.item('a', 'claude', 'x', 'd', ['r'])))).toEqual(['id', 'outil', 'ou', 'debut', 'derniers_echanges'])
    expect(Object.keys(JSON.parse(Classify.fr.item('a', 't', 'e')))).toEqual(['id', 'titre', 'extrait'])
    expect(Object.keys(JSON.parse(Github.fr.blurbItem('n', 'd', 'r', 'TS')))).toEqual(['name', 'description', 'readme', 'langage'])
    expect(Titles.en.prompt('the user', '[]')).toContain('in English')
    expect(Classify.en.task('the user')).toContain('in English')
    expect(Github.en.blurbPrompt('the user', '[]')).toContain('in English')
  })
})

it('carries the shared machine prose convention into project handoffs without rewriting their evidence', async()=>{
 const R=(await import('./i18n/relay.ts')).default
 const convention=(await import('./i18n/machine-prose.ts')).default
 const evidence='> [VPS] verbatim quotation\n```text\n[PC] raw transcript\n```\nID: [GPU]-job-123'
 for(const lang of ['fr','en'] as const){
  const common={why:'quota',cwd:'/workspace/project',file:'/archive/thread.jsonl',title:'Render project',auto:false}
  const go=R[lang].go({...common,plan:evidence})
  const plan=R[lang].plan({...common,marker:'[test-plan]',ask:evidence,last:evidence,replies:evidence,steps:evidence,background:'render host and browser host differ',git:'clean'})
  for(const prompt of [go,plan]){expect(prompt).toContain(convention[lang].rule);expect(prompt).toContain(evidence)}
  expect(plan.startsWith('[test-plan]')).toBe(true)
 }
})

describe('links in weevboss\'s words', () => {
  // 2026-12-15 (« que les liens soient précis et logotés, qu'on te mâche le travail au max »): weevboss sends the exact
  // page that does the thing, never a homepage or a dashboard's root, with good and bad examples, in both languages.
  it('weevboss links to the exact page that does the thing, never a homepage (good and bad examples)', () => {
    for (const l of ['fr', 'en']) {
      const md = core(l)
      const rule = /\n- \*\*(?:A link lands on the exact page|Un lien mène à la page exacte)[^\n]*/.exec(md)?.[0] ?? ''
      expect(rule, l).toContain('(https://hpanel.hostinger.com/domain/example.com/dns)')
      expect(rule, l).toMatch(/(?:never|jamais) (?:« |")(?:go to |va sur )hpanel\.hostinger\.com/)
      expect(rule, l).toContain('github.com/acme/shop/settings/access')
      expect(rule, l).toContain('{{user}}')
    }
  })
})

describe("weevboss's short core and its guides (17 Dec: 18k tokens of rules on every message)", () => {
  it('the core stays short, lists every guide, and both languages have the same guides', () => {
    const topics = (l: string) => bossGuides(l).map(([t]) => t)
    expect(topics('en')).toEqual(['foryou', 'ledger', 'machines', 'projects', 'setup'])
    expect(topics('fr')).toEqual(topics('en'))
    for (const l of ['en', 'fr']) {
      // About a third of what every turn read before (62 KB in English), the voice and examples included.
      expect(core(l).length, l).toBeLessThan(28_000)
      for (const t of topics(l)) expect(core(l), `${l}: ${t}`).toContain(`{{guides}}/${t}.md`)
      // One message per turn, written last: no « speak first » line any more.
      expect(core(l)).not.toMatch(/Speak first, once|Parle d'abord, une fois/)
      // Five real exchanges show the voice.
      expect(core(l).match(/^[1-5]\. /gm)).toHaveLength(5)
      // The pictures the app draws are named with the syntax it reads.
      for (const block of ['status', 'meter', 'timeline', 'compare', 'cards']) expect(core(l), `${l}: ${block}`).toContain(`\`${block}\``)
    }
  })
})
