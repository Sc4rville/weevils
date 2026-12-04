// The onboarding (docs/onboarding.md): at first launch, in one go, in weevboss's thread, then it is over. Decided
// 2026-12-04 21:55 (« oublie les trucs des premiers jours », « faut que ça soit complet », « c'est vite fait »): the
// welcome, then Claude, the phone, the conversations, each one sentence and one tap, each skippable, then the first
// real request ends it. Nothing comes back on the following days: no milestone, no discovery, no offer by itself;
// another computer, a server or the tour only when the person asks. Everything here is pure (onboarding.test.ts);
// server/setup.ts says it, with no model, and chains it on the person's taps and on what the state proves.
import { TRIES, type Try } from '../shared/setup.ts'

/** The steps, in order. */
export const STEPS = ['claude', 'phone', 'convs'] as const
export type Step = (typeof STEPS)[number]

/** One install's onboarding, decided at the hello: its steps, what it started from, which lines were said, when it
 *  ended (its last line, or the person's first real request). */
export interface Plan {
  at: number
  steps: Step[]
  /** Devices signed in at the hello: one more is the phone that scanned the code. */
  devices0: number
  /** Devices with notifications on at the hello: one more is the phone's. */
  push0?: number
  /** Notifications can work here (an https address): without, the phone step is its code alone. */
  pushable?: boolean
  /** Opened on a phone first: the phone step is its notifications. */
  mobile: boolean
  /** When each line was said (a step's own line, and its follow-ups: `phone:in`, `github`). */
  said: Record<string, number>
  done?: number
}

/** What the hello knows of this install. */
export interface HelloFacts {
  mobile: boolean
  devices: number
  push: number
  /** Notifications can work here (an https address). */
  pushable: boolean
  /** The conversations are kept already (a vault, a hub: weevbook/consent.ts), or there is none to keep. */
  kept: boolean
  convs: number
}

/** The steps this install goes through. Claude always (signed in already: one line that says so). The phone unless one
 *  is in already (another device signed in at the hello), or, opened on a phone, unless its notifications are on or
 *  cannot be (no https). The conversations unless they are kept already or there is none. */
export function planSteps(f: HelloFacts): Step[] {
  const steps: Step[] = ['claude']
  if (f.mobile ? f.pushable && f.push === 0 : f.devices <= 1) steps.push('phone')
  if (!f.kept && f.convs > 0) steps.push('convs')
  return steps
}

/** What a step reads of the state now. */
export interface Facts {
  /** Claude (or Codex) can think: proven by a first answer, or Claude Code says it holds a sign-in that is being
   *  checked (the « connected » line comes by itself once Claude answers, or the sign-in comes back). */
  ready: boolean
  checking: boolean
  devices: number
  push: number
  /** The person said yes to keeping their conversations (weevbook/consent.ts). */
  kept: boolean
  github: boolean
  marks: Record<string, number>
}

/** A step is behind the person: done, or skipped (« skip », « not now »). */
export function stepDone(step: Step, plan: Pick<Plan, 'devices0' | 'push0' | 'pushable' | 'mobile'>, f: Facts): boolean {
  const m = f.marks
  switch (step) {
    case 'claude':
      return f.ready || f.checking || !!m['skip:claude']
    case 'phone': {
      if (m['skip:phone']) return true
      // Opened on a phone: its notifications. On a computer: the phone signed in, then its notifications on (when they
      // can be: https).
      const pushed = f.push > (plan.push0 ?? 0)
      return plan.mobile ? pushed : f.devices > plan.devices0 && (!plan.pushable || pushed)
    }
    case 'convs':
      // Answered (yes or not now); a yes keeps them on GitHub: connected, or passed by.
      return !!m['convs:done'] && (!f.kept || f.github || !!m['skip:github'])
  }
}

/** « Step 2 of 3: » while there is more than one step. */
export const stepNumber = (plan: Pick<Plan, 'steps'>, step: Step): { n: number; of: number } => ({ n: plan.steps.indexOf(step) + 1, of: plan.steps.length })

// ---------------------------------------------------------------- the first request

/** The example the last line offers (/#do=try.<id>): that very request, sent to weevboss as the person's own. Older
 *  threads still carry the examples of the journey this replaced: they still work when tapped. */
export { TRIES, type Try }
export const isTry = (x: string): x is Try => (TRIES as readonly string[]).includes(x)

/** What weevboss is told with an example the person tapped (never shown). */
export function tryBrief(t: Try): string {
  const lead = 'The user tapped an example to try at the end of their onboarding (they chose it, it is their request now). Keep it small and quick, and show the result working.'
  return {
    notes: `${lead} Build a small, nice notes app in a new repo, in one session: add, edit and delete notes, kept in the browser. When it works, give them one living link to open it (weevils page or the dev server), in one short message.`,
    recap: `${lead} From their own past conversations (weevils recall, weevils sessions), say in three short lines what they worked on lately, each with a link to pick it up (/#s=<id>). Nothing yet: say so in one line and suggest one thing to start.`,
    status: `${lead} In three short lines: what their agents are doing right now, what waits on them, what finished; each with its link (/#s=<id>). Nothing running: say so in one line and suggest one thing to start.`,
    ping: `${lead} Start a tiny real job in a session (for example a one-minute check of one of their projects, or a small script that waits 60 seconds then prints done) so its end sends a notification to their phone. Say in one line that it pings them in about a minute, and that they can lock their phone meanwhile.`,
    machine: `${lead} Run \`weevils setup\` and look at the machine that just joined: what it is, its projects, and one concrete thing it is good for (agents running there while this one sleeps, its own conversations now in the app). Three lines at most.`,
    asks: `${lead} From your request ledger (the open requests in your digest, \`weevils setup\`), say in three short lines what they asked you lately and where each stands (done, in progress with its session link, waiting on them). Nothing yet: say so in one line, and that from now on everything they ask is noted there.`,
    morning: `${lead} Make it a real automation: every morning at 8:00 their time, a three-line update on their projects (what moved, what waits on them), posted in your thread. Create it the way weevils makes automations, then say in one line when the first one comes and that it shows under Autonomous, where they can pause or change it.`,
    move: `${lead} Move their most recent session that is not yours to their other machine with weevils' own move (its whole conversation goes with it), then say in one line where it carries on, with its link. Only one machine online: say so in one line.`,
  }[t]
}

/** The example the last line offers: their past work when there is some (projects or conversations), else a small app. */
export const firstTry = (o: { projects: number; convs: number }): 'recap' | 'notes' => (o.projects || o.convs ? 'recap' : 'notes')
