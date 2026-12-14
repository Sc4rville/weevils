// Talks about a neutral example project (« shop-app »), as the server sends them: one of each kind, and the states a
// card goes through (a thread, an answer being written, a telling at an age, a test talk). Used by
// src/ui/talks.test.tsx and by a capture that stubs GET /api/foryou and the /api/talks calls (talkFeed, talkFixture).
import type { ForYouFeed, ForYouItem } from '../../shared/foryou.ts'
import { AGE_DEFAULT, KIND_ROLE, TALK_FADE_MS, type Talk, type TalkKind, type TalkLine, type TalkTelling } from '../../shared/talks.ts'

const H = 3_600_000
const D = 24 * H

function talk(kind: TalkKind, o: Partial<Talk> & { headline: string }, now: number): Talk {
  return { id: `t-${kind}`, kind, role: KIND_ROLE[kind], projectId: 'shop-app', at: now - 2 * H, fadesAt: now + TALK_FADE_MS, state: 'open', age: AGE_DEFAULT, lines: [], ...o }
}

/** The news talk (« the tests passed ») told at four mental ages: what POST /api/talks/t-news/telling answers. */
export const NEWS_TELLINGS: Record<number, TalkTelling> = {
  2: { age: 2, headline: 'All good', text: 'Paying had a tiny hiccup. **We fixed it, it works now.**' },
  5: { age: 5, headline: 'The checkout works again', text: 'Since Tuesday the shop got the tax **one cent wrong** on some orders, like a till that drops half a cent; our checks caught it before any customer did. It is **fixed with one line**, and **all 214 checks pass** again. **Nothing for you to do.**' },
  9: { age: 9, headline: 'The tax rounding bug is fixed', text: 'A change on Tuesday made the shop round the tax **down instead of up** when it landed on half a cent, so some totals came out **one cent short**. The checks that compare our total with the payment provider’s caught it. The fix rounds each line once, the provider’s way, and **all 214 checks pass**. It never reached the live shop.' },
  14: {
    age: 14, headline: 'Half-cent tax rounding fixed: 214 of 214 tests pass',
    text: [
      'Three tests in `checkout.spec.ts` had failed since Tuesday’s commit **a41c9e2**, all on carts where a line’s tax lands on exactly half a cent. `roundTax()` in `src/checkout/tax.ts` multiplied price by rate as a float and rounded with `Math.round`: half a cent came out as 0.4999… and **went down instead of up**.',
      'The order total then sat **one cent under** the amount the payment provider computes on its side, and the test comparing the two refused it. The fix is one line: tax is now computed in **integer cents** and rounded half-up once per line, the rule the provider documents (banker’s rounding was weighed and left out for that reason).',
      '`npm test` runs **214 tests, 214 pass**, in 41 s. The commit never reached production, so nobody was charged a wrong amount. What could still bite: `discounts.ts` rounds codes through **a second path** with the same float habit, and no test covers a half-cent discount yet.',
    ].join('\n\n'),
  },
}

/** One open talk of each kind, in the order a stream could show them. None has a thread yet. */
export function talkCards(now = Date.now()): Talk[] {
  return [
    talk('news', {
      headline: 'The checkout tests pass again',
      dek: 'A tax rounding mistake from Tuesday is fixed: 214 of 214 tests pass.',
      telling: NEWS_TELLINGS[5],
    }, now),
    talk('briefing', {
      headline: 'Two weeks from launch, checkout is the one thing left',
      dek: 'Against your goal: **100 paying shops by March**. What moved this week, and what decides the next stretch.',
      figures: [{ value: '23', label: 'commits this week' }, { value: '6', label: 'requests done' }, { value: '1', label: 'blocker left' }],
    }, now),
    talk('pattern', {
      headline: '24 support messages say the same thing',
      dek: 'People cannot find where to change their shipping address. Answer them once, or build something for it?',
      picture: { type: 'pile', count: 24, label: 'messages about the shipping address' },
    }, now),
    talk('fork', {
      headline: 'Ship the new checkout on Friday, or wait for Apple Pay?',
      dek: 'The new checkout is **ready and tested**. Apple Pay needs **about one more week**. Going now gives people the faster page sooner; waiting makes it one launch instead of two. **Your call.**',
      options: [{ id: 'a', label: 'Ship Friday', detail: 'Apple Pay follows a week later' }, { id: 'b', label: 'Wait a week', detail: 'One launch, everything in' }],
    }, now),
    talk('next', {
      headline: 'Now that search ships, filters are the logical next step',
      dek: 'Search went live on Thursday. Half of the searches are for a size or a colour.',
      picture: { type: 'next', from: 'Search', to: 'Filters' },
    }, now),
    talk('pushback', {
      headline: 'The landing page is the wrong fight this week',
      dek: 'Nobody reaches it yet: every new shop this month came from a referral.',
      against: 'You said the landing page comes first.',
    }, now),
    talk('idea', {
      headline: 'Your saved-cart idea fits now',
      dek: 'Since the new checkout, carts already **keep their items for a day**. Making that **a week** is a small step, and the team thinks it could bring back people who left mid-order. **Want to try it?**',
      quote: { text: 'What if the cart remembered what people left in it last time?', at: now - 12 * D },
    }, now),
    talk('milestone', {
      headline: 'A thousand orders, not one failed payment',
      dek: 'The new checkout took its **thousandth order** this morning, nine days after it opened. **Not one payment failed** on the way, and people finish paying **a little faster** than before. Nothing to do, just good news.',
      figure: { value: '1,000', label: 'orders through the new checkout' },
    }, now),
    talk('worth', {
      headline: 'Is the image pipeline worth what it costs?',
      dek: 'A third of this week’s usage went into it, for two commits.',
      picture: { type: 'worth', spent: { label: '% of the week’s usage', value: 34 }, out: { label: 'commits', value: 2 } },
    }, now),
    talk('agree', {
      headline: 'Let’s settle how your machines share the work',
      dek: 'Your laptop took the heavy jobs this week while the server sat idle.',
      picture: { type: 'machines', machines: [{ name: 'laptop', load: 0.92, heavy: true }, { name: 'server', load: 0.08 }] },
      options: [
        { id: 'server', label: 'Heavy work goes to the server', setting: { key: 'placement', value: 'server' } },
        { id: 'here', label: 'Work stays where I start it', setting: { key: 'placement', value: 'here' } },
        { id: 'ask', label: 'Ask me each time', setting: { key: 'placement', value: 'ask' } },
      ],
    }, now),
    talk('first', {
      projectId: undefined,
      headline: 'Tell me what you are building',
      dek: 'In your own words: what it is, and who it is for. Everything we bring you later starts from here.',
    }, now),
    talk('plain', {
      headline: 'Three projects are waiting on the same decision',
      dek: 'It is easier to say than to write. Do you have a minute?',
    }, now),
  ]
}

/** One of the talks above, by id (`t-<kind>`): what GET /api/talks/<id> answers. */
export function talkFixture(id: string, now = Date.now()): Talk | null {
  return talkCards(now).find((x) => x.id === id) ?? null
}

const line = (id: string, n: number, who: TalkLine['who'], text: string, at: number): TalkLine => ({ id: `${id}-${n}`, who, text, at, ...(who === 'team' ? { role: 'product' as const } : { via: 'text' as const }) })

/** The news talk with a thread: a question, the team's answer and the ways out it offers, a second question. */
export function talkWithThread(now = Date.now()): Talk {
  const t = talkFixture('t-news', now)!
  return {
    ...t, opened: true,
    lines: [
      line(t.id, 0, 'you', 'Could someone have paid the wrong amount?', now - 5 * 60_000),
      line(t.id, 1, 'team', '**No.** The mistake only showed up in our checks: the shop people use never ran Tuesday’s change. **No customer paid a wrong price.**', now - 4 * 60_000),
      line(t.id, 2, 'you', 'Is the same mistake hiding anywhere else?', now - 60_000),
    ],
    exits: { action: 'Add a half-cent check for discount codes', session: { id: 's-shop', name: 'shop-app' } },
  }
}

/** The same, while the team writes its second answer: `writing` is what it wrote so far. */
export function talkThinking(now = Date.now()): Talk {
  return { ...talkWithThread(now), thinking: true, writing: 'One place looks alike: **discount codes** work out their own rounding, the same way the tax did. I’m reading it now to see whether a half cent can slip there too.' }
}

/** A talk made to try the feature (`weevils talk --test`): any signed-in device may write in it. */
export function talkTest(now = Date.now()): Talk {
  return { ...talk('news', { headline: 'A talk to try this out', dek: 'Write anything: nothing here reaches weevboss, the requests or the docs.' }, now), id: 't-test', test: true, projectId: undefined }
}

export const talkItem = (t: Talk): ForYouItem => ({ id: `talk:${t.id}`, kind: 'talk', tone: 'neutral', who: 'weevboss', at: t.at, ...(t.projectId ? { projectId: t.projectId } : {}), title: t.headline, text: t.dek ?? t.headline, talk: t, live: true })

/** GET /api/foryou with every talk card (they lead the stream). */
export function talkFeed(now = Date.now(), talks: Talk[] = talkCards(now)): ForYouFeed {
  return { rev: 1, items: talks.map(talkItem), pulse: { working: 0, waiting: 0, delivered: 0, auto: 0 } }
}
