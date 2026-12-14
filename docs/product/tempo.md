# Tempo

How much of the subscriptions and machines weevils' own work may use. One global mode, a priority per repo, a
monthly money cap. Rebuilt on 14 Dec 2026 (the plan: the proposal « Tempo rebuilt: what to build », 13 Dec; requests
r1151 to r1159). It replaces the seven modes, the per-repo pace and the locked-mode panel.

Code: `shared/tempo.ts` (modes and constants), `server/tempo.ts` (the arithmetic, pure, and `TempoStore`, the person's
choices in `DATA_DIR/tempo.json`), `server/tempo-service.ts` (the live state in `DATA_DIR/tempo-state.json`, the
2-minute tick, the start door), `server/index.ts` (what it reads: meters, machines, money; `GET/POST /api/tempo`,
`GET /api/machine/seats`), `server/core.ts` (`create()` asks the door), `next/src/factory.tsx` (the screen),
`src/ui/tempo.tsx` (the hook, the star).

## The one rule

weevils' own work (agents, weevboss, automations) never takes a subscription meter past the mode's line. The
person's own word goes up to the real limit: a session they start from the app, a request where they said « now » or
named a model (« use Opus », « use Fable »). Pause stops every new agent but the person's own.

## The five modes

| Mode | Line on every meter | Seats it may fill | New agents, per step | At most per repo | Models (light, usual, hard) |
|---|---|---|---|---|---|
| Pause | 0 % | none | — | 0 | — |
| Standby | 25 % | 10 % (at least 1) | a quarter, every 60 min | 1 | Haiku, Sonnet, Opus |
| Cruise | 50 % | 40 % (at least 2) | a quarter, every 30 min | 2 | Sonnet, Opus, Opus |
| Turbo | 75 % | 70 % (at least 2) | a quarter, every 15 min | 3 | Sonnet, Opus, Fable |
| Max | 90 % | all | a quarter, every 10 min | 4 | Sonnet, Opus, Fable |

A new install starts on Cruise. Fleet and Swarm are gone: a saved one reads as Max; `veille` is Standby.

## The meters, and the unit

- **Every meter, every account** (r1151): Claude's 5-hour window, its week and Fable's own weekly cap, for each
  account signed in (or the one), and Codex's when Codex is on. A reading older than 15 minutes is not trusted.
- **The unit**: the meter percent an hour of agent work takes, learned per provider and plan from two readings in a
  row against the hours worked meanwhile on every machine (a working session and each of its working sub-agents is
  one agent). Models are spread by weight (an hour of Fable 2.8 of Opus, Sonnet 0.17, Haiku 0.01) until each is
  measured. A meter never read is estimated from the hours worked against the plan's default, and says so.
- **Daily pacing** (r1152): today's room on a meter = (line − where it stood this morning) / days left in its window,
  minus what was spent today and the hours already booked. A start books its kind's hours (light 15 min, usual 1 h,
  hard 1 h 54) and starts when there is room for 15 minutes; the brake stops an agent at the line after its step.
- **The brake**: an account past the line asks its newest agents to finish their step, write where they stopped and
  end their turn; at Fable's own cap a Fable agent carries on with Opus. When the window reopens they are told to go on.

## The seats

Measured on every machine online (r1153): about one core and 0.6 GB of memory per working agent, keeping 20 % of
the cores and 15 % of the memory free; a gentle machine (a laptop or a PC someone uses) counts half its cores; a
machine asleep or turned off in Your factory counts none. A hot machine loses a seat; 30 calm minutes give it back.
Other machines answer `GET /api/machine/seats` (older ones: their jobs capacity).

## No runaway agents

New agents start in steps (r1156): a quarter of the mode's seats, refilled on the mode's clock; at most 4 per repo in
any mode, sub-agents counted. A provider error (a quota or API interruption) halves that provider's agents; one comes
back per 15 calm minutes. The 36-fortnight simulation (`server/tempo-sim.test.ts`: a VPS and a gentle PC asleep at
night, the person's own sessions, provider errors, a burst of 50 helpers) never crosses a line or a seat count,
starts most of what is asked, and never more than a few agents in 10 minutes.

## Models in code, your word first

weevboss rates each start light, usual or hard (`weevils new|do --kind`, with `--ask rN` for the request it serves);
the mode's table gives the model and the effort (light low, hard high). A model named by the person or the agent
always wins. The person's own start from the app keeps their usual model (r1155). Codex starts keep Codex's model.

## Priority per repo

A star per repo (r1159): Normal; Focus (starts first, a 3× share when seats are short); Hold (takes requests, starts
nothing until the person says « now »). An older per-repo mode set above the global one became Focus, Pause became Hold.

## Money

A monthly cap on money spent beyond the plans (r1157): fast mode, GPU pods, extra usage. It starts at 0: nothing paid
until the person raises it, from the app only (an agent's request is refused). Fast mode (`/fast`) is refused while
nothing is left; sessions get `WEEVILS_MONEY_LEFT` and, at 0, fast mode switched off; weevils never confirms a
« use credits » prompt by itself. GPU pods are never started by a mode: weevboss proposes them as a decision, within
what is left. What is counted: this machine's fast-mode entries at list prices and running pods' hourly rate.

## The screen

Your factory, Tempo (r1158, r1154): the mode's icon and name, four cells (Standby to Max; Pause is a tap on the lit
cell, below), one bar (the main meter, its line, today's room in stripes), a dot per seat. Holding the bar shows every meter;
the money row there takes ±10 $. A tap on a cell shows its line on the bar for a moment, then takes it (a second tap
takes it at once; meanwhile a tap on the mode in use cancels); otherwise a tap on the mode in use is Pause. The five
icons are drawn in the System theme's line style: a frame filling up one stroke per mode.

## How a start goes

```mermaid
flowchart TD
  A[Meters of every account] --> B[The mode's line and today's room]
  C[Seats of every machine] --> D{The start door}
  B --> D
  E[Steps, repo limit, priority] --> D
  D -->|room| F[Starts with the table's model]
  D -->|no room| G[Waits: 429, said in the mode's words]
```

A held start answers 429 with why (Pause, Hold, the line, seats, the step and when it opens, the repo's limit, a
provider error); `weevils new` exits 75, which weevboss reads as « queued », not a failure. Tempo raises the request
again when there is room (once, then after the mode's wait, doubled each time, at most once a day).

## Not yet

- Agents started directly on another machine's own weevilsd (not through the main one) skip the door.
- Fast mode on other machines is always off (they do not know the money left yet).
- Money counts only this machine's fast-mode entries and pod rates, not extra usage billed by the provider.
- The pod watchdog (stop a pod when the money runs out) is not built.
