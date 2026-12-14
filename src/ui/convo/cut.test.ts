// The cut of a reply being revealed (cut.ts): as the reveal advances, and as a draft grows, the structure the reader
// (md.ts) finds never flips: a block keeps its kind once shown, no mark shows raw, what reads whole comes whole.
import { expect, it } from 'vitest'
import { blocks, spans, type Block } from '../md'
import { shownText } from './cut'

const SAMPLES: Record<string, string> = {
  prose: 'Three things, in this order.\n\nThe payment form passed its tests overnight: it is ready for your look. The product page waits on one choice of yours.',
  bold: 'I kept **only the layout** and the *colours stay yours*, as _you asked_ and __nothing else__ moved.\n\nA second paragraph with **bold at the end**',
  headings: '# Title here\n\nSome words.\n\n## Second level\n\n**Next steps**\n\nThen a sentence.\n\n**Note:** this one is a paragraph, not a heading.\n\n**Done:**\n\nAfter it.',
  lists: 'Here is the plan:\n\n- first item with **bold**\n- second item\n  - a nested one\n  - another nested\n- third\n\n1. one thing\n2. two things\n3. three things\n\nThe end.',
  quote: 'They said:\n\n> keep it simple\n> and short\n\nSo I did.',
  table: 'The numbers:\n\n| Page | Time |\n|---|---|\n| Home | 0.4 s |\n| Shop | 0.9 s |\n\nBoth are under a second.',
  tableLast: 'The numbers:\n\n| Page | Time |\n|---|---|\n| Home | 0.4 s |',
  code: 'Run this:\n\n```sh\nnpm install\nnpm run build\n```\n\nThen open the page.',
  longCode: 'The file:\n\n```ts\n' + Array.from({ length: 14 }, (_, i) => `const v${i} = ${i}`).join('\n') + '\n```\n\nThat is all.',
  mermaid: 'How it flows:\n\n```mermaid\nflowchart TD\n  A[Phone] --> B[Server]\n  B --> C[Agent]\n```\n\nSimple.',
  fold: 'Short answer: yes.\n\n+++ See the detail\nA longer explanation\nover two lines.\n+++\n\nAnything else?',
  flow: 'The path is short.\n\nPhone → weevils → agent\n\nNothing more.',
  arrowProse: 'I moved the file → done, and the tests pass.\n\nNext.',
  links: 'See [the page](https://example.com/a_b/c) and also https://example.com/a/very/long/address/that/goes/on/and/on?with=things for more, or [no target](#) here.',
  commands: 'Type `npm run build` and then `git status` to check. A lone backtick ` stays as it is.\n\nDone.',
  chips: 'To connect your mail, tap [[setup:mail]] and then [[setup:key:OPENAI_API_KEY]] when asked.\n\n[[win]]**The build is green.** Good.',
  strays: 'A price of 5 * 3 and a snake_case_name and 2 * 4 * 6 stay as they are.\n\nAlso a lone ** here and a_b.',
  french: "C'est fait : la page « produit » est **prête**, et l'autre n'attend que *ton choix*.\n\n- d'abord le formulaire\n- puis l'aperçu",
  rule: 'Before.\n\n---\n\nAfter.',
  inline: 'See [the docs](https://docs.example.com/guide#setup) or https://example.com/a/very/long/path/that/keeps/going?with=params&and=more_things for more.\nTo connect mail, use [[setup:mail]] then run `weevils mail --check` once.\n[[win]] **Tests pass on all three machines** after the fix.\nThis is _really_ important and __very__ bold, with *italic text* inside.\nA **bold phrase with *italic inside* it** ends here.',
  strayLines: 'Compute 2 * 3 = 6 and keep it.\nA stray **star that never closes, and more words after it.\nSnake_case_names like user_id stay as they are, and _open never closes either.\nA lone `backtick here too.',
  mixed: '**Done:** the page loads in `0.4 s`.\n\n1. **The form** passed.\n2. The page waits on [your choice](https://example.com/x).\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n```\nok\n```\n\nNeeds you: nothing.',
}

/** A block's readable text, without the marks: what the eye sees of it. */
const plain = (t: string): string => spans(t).map((p) => (p.kind === 'text' ? p.s : plain(p.s))).join('').replace(/\u2060/g, '')
const seen = (b: Block): string =>
  b.kind === 'para' || b.kind === 'heading' || b.kind === 'quote' ? plain(b.text)
    : b.kind === 'list' ? b.items.map((it) => plain(it.text) + it.sub.map((s) => `/${plain(s)}`).join('')).join('|')
      : b.kind === 'code' ? b.body : b.kind === 'table' ? JSON.stringify([b.head, b.rows]) : b.kind === 'fold' ? b.summary + b.body.map(seen).join('') : ''
const kindOf = (b: Block) => (b.kind === 'heading' ? `h${b.level}` : b.kind === 'list' ? (b.ordered ? 'ol' : 'ul') : b.kind)
const WHOLE = new Set(['code', 'table', 'fold'])

/** What may never happen between one paint and the next. */
function check(name: string, prev: Block[], next: Block[], shown: string) {
  const where = `${name}: « ${shown.slice(-60)} »`
  // No mark left raw at the end of what is shown.
  const last = next.at(-1)
  if (last && (last.kind === 'para' || last.kind === 'heading')) expect(/^\s*(#{1,6}|[-*+•]|\d{1,3}[.)]|>)\s*$/.test(last.text), `a mark alone, ${where}`).toBe(false)
  for (let i = 0; i < prev.length; i++) {
    const a = prev[i], b = next[i]
    expect(b, `a block vanished, ${where}`).toBeDefined()
    expect(kindOf(b), `block ${i} changed kind, ${where}`).toBe(kindOf(a))
    if (WHOLE.has(a.kind)) expect(seen(b), `a whole block changed, ${where}`).toBe(seen(a))
    // What the eye read stays where it was: a block only ever grows.
    else expect(seen(b).startsWith(seen(a)), `block ${i} rewrote itself: « ${seen(a).slice(-50)} » then « ${seen(b).slice(-50)} », ${where}`).toBe(true)
  }
}

const FINAL = (text: string) => blocks(text)

for (const [name, text] of Object.entries(SAMPLES)) {
  it(`a finished reply revealed character by character never flips: ${name}`, () => {
    let prev: Block[] = []
    for (let n = 0; n <= text.length; n++) {
      const shown = shownText(text, n, true)
      const next = blocks(shown)
      check(name, prev, next, shown)
      // Whole blocks are the final ones, never a part of them.
      const fin = FINAL(text)
      next.forEach((b, i) => { if (WHOLE.has(b.kind)) expect(seen(b), `${name}: a part of a whole block at ${n}`).toBe(seen(fin[i])) })
      prev = next
    }
    expect(shownText(text, text.length, true)).toBe(text)
    expect(shownText(text, text.length + 50, true)).toBe(text)
  })

  // A mark that never closes can only be known for what it is once its line is over: until then it is taken for an
  // emphasis being written (the other choice would show every bold raw first).
  if (name === 'strayLines' || name === 'strays') continue
  it(`a draft that grows, revealed behind its end, never flips: ${name}`, () => {
    let prev: Block[] = []
    // The reveal trails the end of the draft by a few characters, as on screen; then the reply lands whole.
    for (let m = 1; m <= text.length; m++) {
      const draft = text.slice(0, m)
      const shown = shownText(draft, Math.max(0, m - 7), false)
      const next = blocks(shown)
      check(name, prev, next, shown)
      prev = next
    }
    for (let n = Math.max(0, text.length - 7); n <= text.length; n++) {
      const shown = shownText(text, n, true)
      const next = blocks(shown)
      check(name, prev, next, shown)
      prev = next
    }
  })
}

it('cuts between words, and closes what is open', () => {
  const t = 'I kept **only the layout** and the colours.'
  expect(shownText(t, 4, true)).toBe('I')
  expect(shownText(t, 14, true)).toBe('I kept **only**')
  expect(shownText(t, 18, true)).toBe('I kept **only the**')
  expect(shownText(t, 30, true)).toBe('I kept **only the layout** and')
  // A draft's last word may be half written: it waits.
  expect(shownText('The payment fo', 99, false)).toBe('The payment')
  expect(shownText('The **payment fo', 99, false)).toBe('The **payment**')
})

it('a mark never shows alone, a command, a link and a chip come whole', () => {
  expect(shownText('# Title', 1, true)).toBe('')
  expect(shownText('Words.\n\n- item one', 9, true)).toBe('Words.')
  expect(shownText('Words.\n\n- item one', 14, true)).toBe('Words.\n\n- item')
  expect(shownText('Type `npm run build` now', 12, true)).toBe('Type')
  expect(shownText('Type `npm run build` now', 20, true)).toBe('Type `npm run build`')
  expect(shownText('See [the page](https://example.com/a) now', 6, true)).toBe('See')
  expect(shownText('See [the page](https://example.com/a) now', 10, true)).toBe('See [the page](https://example.com/a)')
  expect(shownText('**Note:** this one is a paragraph', 9, true)).toBe('**Note:** this')
  expect(shownText('Tap [[setup:mail]] now', 8, true)).toBe('Tap')
  // In a draft, what opened and has not closed yet waits.
  expect(shownText('Type `npm run bu', 99, false)).toBe('Type')
  expect(shownText('See [the page](https://exam', 99, false)).toBe('See')
})

it('code and tables come in one piece, as soon as they are reached', () => {
  const t = 'Run:\n\n```\na\nb\n```\n\nDone.'
  expect(shownText(t, 5, true)).toBe('Run:')
  expect(shownText(t, 8, true)).toBe('Run:\n\n```\na\nb\n```')
  // A draft whose block is not closed yet shows nothing of it.
  expect(shownText('Run:\n\n```\na\nb', 99, false)).toBe('Run:')
  expect(shownText('Nums:\n\n| A | B |', 99, false)).toBe('Nums:')
  expect(shownText('Nums:\n\n| A | B |\n|---|---|\n| 1 | 2 |', 99, false)).toBe('Nums:')
  expect(shownText('Nums:\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\nAfter', 99, false)).toBe('Nums:\n\n| A | B |\n|---|---|\n| 1 | 2 |')
})

it('is cheap: a long reply cut a thousand times', () => {
  const long = Array.from({ length: 60 }, (_, i) => `Paragraph ${i} with **some bold** and a \`command\` and [a link](https://example.com/${i}) in it, long enough to wrap.`).join('\n\n')
  expect(long.length).toBeGreaterThan(6000)
  const t0 = performance.now()
  for (let i = 0; i < 1000; i++) shownText(long, (i * 7) % long.length, true)
  // A generous bound (it takes about 50 ms): it catches a cut that rereads everything, not a busy machine.
  expect(performance.now() - t0).toBeLessThan(3000)
})
