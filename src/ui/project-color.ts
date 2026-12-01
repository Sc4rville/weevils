// The one place a project's colour is decided, so a session row anywhere (the Sessions list, a side bar band, a
// dispatch trail, the session screen) wears the same colour as its repo's band: never a colour of its own, never a
// hash of the session (2026-12-01: a weevils session was indigo under a magenta weevils band, and each conversation
// with no repo got a random pink or purple).
import type { Project } from '../../shared/api.ts'
import { selfProject } from './recursive-identity.ts'

/** The reserved project of conversations started with no repo (server/projects.ts MISC). */
export const NO_REPO = 'divers' // i18n-ignore : identifiant, jamais affiché tel quel

/** The automations' project (their runs' sessions): the Autonomous band's colour. */
export const AUTO = 'auto' // i18n-ignore : identifiant, jamais affiché tel quel
export const AUTO_COLOR = 'var(--h24)'
/** weevils' own repo: the base of its band's gradient (foryou.css .recursive-identity). */
export const SELF_COLOR = 'color-mix(in oklch, var(--fy-g1), var(--fy-g2) 30%)'
/** No repo: one neutral tone, as light as a project's band in every theme, with no hue. */
export const NO_REPO_COLOR = 'oklch(from var(--p0) l 0 h)'

/** A project's colour as the app paints its band. */
export function projectColor(p: Project | undefined, colors: Record<string, string>): string {
  if (p && selfProject(p)) return SELF_COLOR
  if (p?.id === AUTO) return AUTO_COLOR
  if (!p || p.id === NO_REPO) return NO_REPO_COLOR
  return `var(--${colors[p.id] ?? 'p0'})`
}

/** A session's colour: its project's, from the same rule; a session whose project is gone is a no-repo one. */
export function sessionColor(projectId: string | null | undefined, projects: readonly Project[], colors: Record<string, string>): string {
  if (projectId === AUTO) return AUTO_COLOR
  return projectColor(projectId ? projects.find((p) => p.id === projectId) : undefined, colors)
}
