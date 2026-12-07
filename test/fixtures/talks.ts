// One talk of each kind about a neutral example project (« shop-app »): used by src/ui/talks.test.tsx and by a capture
// that stubs GET /api/foryou and /api/talks/<id> before the server part runs (talkFeed, talkFixture).
import type { ForYouFeed, ForYouItem } from '../../shared/foryou.ts'
import { KIND_ROLE, TALK_FADE_MS, type Talk, type TalkCard, type TalkKind } from '../../shared/talks.ts'

const H = 3_600_000
const D = 24 * H

function card(kind: TalkKind, o: Partial<TalkCard> & { headline: string }, now: number): TalkCard {
  return { id: `t-${kind}`, kind, role: KIND_ROLE[kind], projectId: 'shop-app', at: now - 2 * H, fadesAt: now + TALK_FADE_MS, state: 'open', ...o }
}

/** The cards, in the order a stream could show them. */
export function talkCards(now = Date.now()): TalkCard[] {
  return [
    card('briefing', {
      headline: 'Two weeks from launch, checkout is the one thing left',
      dek: 'Against your goal: 100 paying shops by March. What moved this week, and what decides the next stretch.',
      figures: [{ value: '23', label: 'commits this week' }, { value: '6', label: 'requests done' }, { value: '1', label: 'blocker left' }],
    }, now),
    card('pattern', {
      headline: '24 support messages say the same thing',
      dek: 'People cannot find where to change their shipping address. Answer them once, or build something for it?',
      picture: { type: 'pile', count: 24, label: 'messages about the shipping address' },
    }, now),
    card('fork', {
      headline: 'Subscriptions or one-off orders first?',
      dek: 'Both are half-built. Only one can ship before the launch.',
      options: [{ id: 'a', label: 'Subscriptions', detail: 'Recurring revenue, more work on billing' }, { id: 'b', label: 'One-off orders', detail: 'Ships in days, simpler checkout' }],
    }, now),
    card('next', {
      headline: 'Now that search ships, filters are the logical next step',
      dek: 'Search went live on Thursday. Half of the searches are for a size or a colour.',
      picture: { type: 'next', from: 'Search', to: 'Filters' },
    }, now),
    card('pushback', {
      role: 'critic',
      headline: 'The landing page is the wrong fight this week',
      dek: 'Nobody reaches it yet: every new shop this month came from a referral.',
      against: 'You said the landing page comes first.',
    }, now),
    card('idea', {
      headline: 'Your idea is ready',
      dek: 'Gift cards need the new checkout, which shipped yesterday. Shall we do it now?',
      quote: { text: 'One day I want people to offer a shop as a gift card.', at: now - 10 * D },
    }, now),
    card('milestone', {
      headline: 'What does this unlock?',
      dek: 'The first hundred orders went through without a single refund.',
      figure: { value: '100', label: 'orders' },
    }, now),
    card('worth', {
      headline: 'Is the image pipeline worth what it costs?',
      dek: 'A third of this week’s usage went into it, for two commits.',
      picture: { type: 'worth', spent: { label: '% of the week’s usage', value: 34 }, out: { label: 'commits', value: 2 } },
    }, now),
    card('agree', {
      headline: 'Let’s settle how your machines share the work',
      dek: 'Your laptop took the heavy jobs this week while the server sat idle.',
      picture: { type: 'machines', machines: [{ name: 'laptop', load: 0.92, heavy: true }, { name: 'server', load: 0.08 }] },
      options: [
        { id: 'server', label: 'Heavy work goes to the server', setting: { key: 'placement', value: 'server' } },
        { id: 'here', label: 'Work stays where I start it', setting: { key: 'placement', value: 'here' } },
        { id: 'ask', label: 'Ask me each time', setting: { key: 'placement', value: 'ask' } },
      ],
    }, now),
    card('first', {
      projectId: undefined,
      headline: 'Tell me what you are building',
      dek: 'In your own words: what it is, and who it is for. Everything we bring you later starts from here.',
    }, now),
    card('plain', { headline: 'We need to talk' }, now),
  ]
}

/** A talk of each kind with its opening line(s): what GET /api/talks/<id> answers. */
export function talkFixture(id: string, now = Date.now()): Talk | null {
  const c = talkCards(now).find((x) => x.id === id)
  if (!c) return null
  const said = (text: string, i: number) => ({ id: `${id}:l${i}`, who: 'team' as const, text, at: c.at + i * 1000 })
  const opening: Record<TalkKind, string[]> = {
    briefing: ['You set out to have a hundred paying shops by March. We have thirty-one, and the curve bends up since the referral link.', 'This week the catalogue and the search landed. What decides the next stretch is checkout: until it takes cards, nothing else counts. What do you think?'],
    pattern: ['Twenty-four messages since Monday, all asking where to change a shipping address.', 'We can answer each one, or put the address on the order page so nobody has to ask. Which one?'],
    fork: ['Subscriptions and one-off orders are both half-built, and only one fits before the launch.', 'Subscriptions bring recurring revenue but need billing work. One-off orders ship in days. Where do you lean?'],
    next: ['Search went live on Thursday, and half of the searches name a size or a colour.', 'Filters would answer exactly that. Shall we make them the next step?'],
    pushback: ['I think the landing page is the wrong fight this week.', 'Every new shop this month came from a referral; nobody reaches the landing yet. I would put the week into checkout. Tell me if I am wrong.'],
    idea: ['On the twenty-sixth you said you wanted people to offer a shop as a gift card.', 'It needed the new checkout, which shipped yesterday. We can start now. Shall we?'],
    milestone: ['One hundred orders, and not one refund.', 'That is the proof the flow works. What does it unlock for you: ads, a second market, or a price change?'],
    worth: ['A third of this week’s usage went into the image pipeline, and it gave two commits.', 'It may still be worth it, but it is the biggest gap between cost and result right now. Keep going, pause it, or change the approach?'],
    agree: ['This week your laptop carried the heavy jobs while the server sat almost idle.', 'This is your call, not ours. Where should heavy work go from now on?'],
    first: ['Tell me what you are building, in your own words: what it is, and who it is for.'],
    plain: ['Something has been building up across three projects, and it is easier to say than to write.', 'Do you have a minute?'],
  }
  return { ...c, lines: opening[c.kind].map(said), voices: undefined }
}

/** GET /api/foryou with every talk card first (they lead the stream), then a plain note. */
export function talkFeed(now = Date.now()): ForYouFeed {
  const talks: ForYouItem[] = talkCards(now).map((t) => ({ id: `talk:${t.id}`, kind: 'talk', tone: 'neutral', who: 'weevboss', at: t.at, projectId: t.projectId, text: t.headline, talk: t, live: true }))
  return { rev: 1, items: talks, pulse: { working: 0, waiting: 0, delivered: 0, auto: 0 } }
}
