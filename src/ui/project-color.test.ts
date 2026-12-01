import { describe, expect, it } from 'vitest'
import type { Project } from '../../shared/api'
import { AUTO_COLOR, NO_REPO_COLOR, SELF_COLOR, projectColor, sessionColor } from './project-color'

const repo = (id: string, extra: Partial<Project> = {}) => ({ id, name: id, repos: [id], ...extra }) as unknown as Project
const self = repo('weevils', { installation: { id: 'i1' } } as unknown as Partial<Project>)
const projects = [self, repo('notes'), repo('garden'), repo('divers', { repos: [] }), repo('auto', { repos: [] })]
const colors = { weevils: 'p3', notes: 'p8', garden: 'p12', divers: 'p5', auto: 'p1' }

describe('a session wears its repo colour, from one rule', () => {
  it('a repo session takes the colour of its repo band', () => {
    expect(sessionColor('notes', projects, colors)).toBe('var(--p8)')
    expect(sessionColor('notes', projects, colors)).toBe(projectColor(projects[1], colors))
  })
  it('a weevils session takes the base of the weevils band gradient, never its plain slot', () => {
    expect(sessionColor('weevils', projects, colors)).toBe(SELF_COLOR)
    expect(sessionColor('weevils', projects, colors)).not.toBe('var(--p3)')
  })
  it('every session with no repo shares one neutral colour, never a per-session hash', () => {
    expect(sessionColor('divers', projects, colors)).toBe(NO_REPO_COLOR)
    expect(sessionColor(null, projects, colors)).toBe(NO_REPO_COLOR)
    expect(sessionColor('gone-project', projects, colors)).toBe(NO_REPO_COLOR)
  })
  it('an automation run takes the Autonomous band colour', () => {
    expect(sessionColor('auto', projects, colors)).toBe(AUTO_COLOR)
    expect(sessionColor('auto', [], colors)).toBe(AUTO_COLOR)
  })
})
