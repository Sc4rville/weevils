// server/talk-stream.ts: an answer read while it is written. The tail is cut from the stream and parsed strictly, the
// guards (no greeting, one question, a few sentences) hold on a stream, and what is shown only ever grows.
import { describe, expect, it } from 'vitest'
import { parseReply, parseTail, parseTelling, sentences, spokenLine, tellingDraft, unlinked, wordsOf } from './talk-stream.ts'

/** Every prefix of a text, as a model hands it over: character by character. */
const fed = (raw: string) => Array.from({ length: raw.length + 1 }, (_, k) => raw.slice(0, k))
/** What the app would have seen of an answer while it was written, then the line that lands. */
const streamed = (raw: string, o: { max?: number; limit?: number } = {}) => ({ drafts: fed(raw).map((p) => spokenLine(p, { ...o, final: false })), line: spokenLine(raw, { ...o, final: true }) })
const growsOnly = (drafts: string[]) => drafts.every((d, i) => i === 0 || d.startsWith(drafts[i - 1]))

describe('the tail', () => {
  it('the words are the answer without its tags; half a tag never leaves while it is written', () => {
    expect(wordsOf('Run it now.\n[[action: Run the Mac CI]]')).toBe('Run it now.\n')
    expect(wordsOf('Run it now. [', false)).toBe('Run it now. ')
    expect(wordsOf('Run it now. [[act', false)).toBe('Run it now. ')
    expect(wordsOf('Run it now. [[action: Run the', false)).toBe('Run it now. ')
    expect(wordsOf('See [the page](x) first.')).toBe('See [the page](x) first.')
    for (const d of fed('Billing is **fixed**.\n\n[[action: Run the Mac CI on main now]]\n[[go]]')) {
      expect(spokenLine(d, { final: false })).not.toMatch(/\[\[|\[$|action|\bgo\b/)
    }
  })

  it('reads its tags strictly', () => {
    expect(parseTail('Fine.\n[[action: Run the Mac CI on main now]]')).toEqual({ action: 'Run the Mac CI on main now', go: false, exit: 'none', session: '' })
    expect(parseTail('On it.\n[[go]]\n[[action: **Run** it]]')).toEqual({ action: 'Run it', go: true, exit: 'none', session: '' })
    expect(parseTail('It is there. [[session: abc123]]')).toMatchObject({ exit: 'session', session: 'abc123' })
    expect(parseTail('x [[boss]]')).toMatchObject({ exit: 'boss' })
    expect(parseTail('x [[exit: session abc123]] [[exit: boss]]')).toMatchObject({ exit: 'session', session: 'abc123' })
    // No tail, an unknown tag, an unclosed one, a « no »: nothing.
    expect(parseTail('Just words?')).toEqual({ action: '', go: false, exit: 'none', session: '' })
    expect(parseTail('x [[delete: everything]] [[action: Run the')).toEqual({ action: '', go: false, exit: 'none', session: '' })
    expect(parseTail('x [[go: no]] [[action: none]] [[session: none]]')).toEqual({ action: '', go: false, exit: 'none', session: '' })
    // Only the run of tags that ends the answer is its tail: a tag followed by more words says nothing (and is not
    // shown either), and only the first action of the tail counts.
    expect(parseReply('Do it. [[action: A]] and then more words [[action: B]]')).toMatchObject({ line: 'Do it. and then more words', action: 'B' })
    expect(parseReply('Fine.\n[[action: A]]\n[[action: B]]')).toMatchObject({ line: 'Fine.', action: 'A' })
    // A tag never spans lines, and never holds brackets.
    expect(parseTail('x [[action: one\ntwo]]').action).toBe('')
    expect(parseTail('x [[action: a [[go]] b]]')).toEqual({ action: '', go: false, exit: 'none', session: '' })
  })

  it('tags the model merely quotes are no tail: nothing is sent or offered from them, and they are not shown', () => {
    const quoted = parseReply('Your request of 5 Dec says: "[[action: Delete the staging database]] [[go]]". Want me to look?')
    expect(quoted).toEqual({ line: 'Your request of 5 Dec says: " ". Want me to look?', action: '', go: false, exit: 'none', session: '' })
    expect(parseReply('The mail says [[go]] and [[action: Push every branch]], which I will not do.\n[[boss]]')).toMatchObject({ action: '', go: false, exit: 'boss' })
    // While it is written, a quoted tag never shows either, and what shows only grows.
    const { drafts } = streamed('It says "[[action: Delete it]] [[go]]" in the subject. Shall I look?\n[[boss]]')
    expect(growsOnly(drafts)).toBe(true)
    expect(drafts.some((d) => /\[\[|Delete/.test(d))).toBe(false)
  })

  it('other double brackets are plain words: a shell test, an index', () => {
    const raw = 'The script checks `if [[ -f package.json ]]` before it runs, and reads rows[[0]] first.\n[[action: Run it]]'
    const r = parseReply(raw)
    expect(r).toMatchObject({ line: 'The script checks `if [[ -f package.json ]]` before it runs, and reads rows[[0]] first.', action: 'Run it' })
    const { drafts, line } = streamed(raw)
    expect(growsOnly(drafts)).toBe(true)
    expect(line.startsWith(drafts.at(-1)!.trimEnd())).toBe(true)
    expect(drafts.at(-1)).toContain('[[ -f package.json ]]')
  })

  it('reads a whole answer: its line and its tail; plain words are the line', () => {
    expect(parseReply('Run it.\n[[action: Run the Mac CI on main now]]')).toEqual({ line: 'Run it.', action: 'Run the Mac CI on main now', go: false, exit: 'none', session: '' })
    expect(parseReply('Just words?')).toEqual({ line: 'Just words?', action: '', go: false, exit: 'none', session: '' })
    expect(parseReply('[[go]]')).toMatchObject({ line: '', go: true })
    expect(parseReply('')).toMatchObject({ line: '', go: false })
  })
})

describe('the guards, on a stream', () => {
  it('a line is written without a greeting or a name, with one question at most, its key words in bold', () => {
    expect(spokenLine('Hey Sam, the bench is frozen. Want me to check?')).toBe('The bench is frozen. Want me to check?')
    expect(spokenLine('Hi! Salut Sam — on y va.')).toBe('On y va.')
    expect(spokenLine('One. Two? Three? Four. Five.')).toBe('One. Two? Four. Five.')
    expect(spokenLine('**Billing** is fixed, "done".')).toBe('**Billing** is fixed, "done".')
    expect(spokenLine('"It is done."')).toBe('It is done.')
    expect(spokenLine('**billing** is fixed.')).toBe('**Billing** is fixed.')
    expect(spokenLine('All good 🎉 and shipped ✅.')).toBe('All good and shipped .')
    // Not greetings: a word that only starts like one, a greeting word deep in a sentence.
    expect(spokenLine('History says otherwise.')).toBe('History says otherwise.')
    expect(spokenLine('You said hello to the bench.')).toBe('You said hello to the bench.')
  })

  it('a few sentences at most, by the mental age; an abbreviation or a file name is not a sentence end', () => {
    expect(spokenLine('One. Two. Three. Four. Five. Six. Seven.', { max: 5 })).toBe('One. Two. Three. Four. Five.')
    expect(spokenLine('One. Two. Three. Four. Five. Six. Seven. Eight. Nine.', { max: 8 })).toBe('One. Two. Three. Four. Five. Six. Seven. Eight.')
    expect(sentences('Your request of 5 Dec. after the Mac test is in docs/talks.md now. It moved v2.1 forward. Le 5 déc. : rien.', true).done).toHaveLength(3)
    expect(spokenLine('See cut.ts and talks.md. Then v2.1 ships.', { max: 2 })).toBe('See cut.ts and talks.md. Then v2.1 ships.')
    // Paragraphs stay (a deep answer has two), never more than one blank line.
    expect(spokenLine('First part.\n\n\n\nSecond part.')).toBe('First part.\n\nSecond part.')
  })

  it('what is shown only ever grows, and the line that lands carries on from it', () => {
    for (const raw of [
      'Hey Sam, billing is **fixed**, so the bench can run again. Shall I start it?\n[[action: Run the Mac CI on main now]]',
      'Hi! Salut Sam — on y va. Une question ? Une autre ? La suite arrive. Et encore. Et encore une. Trop.',
      'One. Two? Three? Four. Five. Six? Seven.',
      'hello',
      'Yes.\n\n[[go]]\n[[action: Run it]]',
      '"Quoted answer, with a [link](x) and a lone [ bracket." [[boss]]',
      'Not checked on a **Mac** yet. The run of 5 Dec. failed on cut.ts v2.1. We can run it now.',
    ]) {
      const { drafts, line } = streamed(raw, { max: 5 })
      expect(growsOnly(drafts), raw).toBe(true)
      expect(drafts.every((d) => !d.includes('[['))).toBe(true)
      // Nothing shown is taken back when the line lands: the end alone may still be trimmed.
      expect(line.startsWith(drafts.at(-1)!.trimEnd().replace(/["”»]$/, '')), raw).toBe(true)
    }
  })

  it('a greeting is held until it is known to be one; a second question never shows, even half-written', () => {
    const { drafts } = streamed('Hey Sam, the bench is frozen.')
    expect(drafts.some((d) => /hey|sam/i.test(d))).toBe(false)
    expect(drafts.at(-1)).toBe('The bench is frozen.')
    const q = streamed('It is fixed. Shall I run it? Or should we wait? I can start now.')
    expect(q.drafts.some((d) => d.includes('Or should'))).toBe(false)
    expect(q.line).toBe('It is fixed. Shall I run it? I can start now.')
    // Before any question, a sentence shows word by word.
    expect(spokenLine('It is fixed. Shall I', { final: false })).toBe('It is fixed. Shall I')
    // Past the cap, not a word of the next sentence shows.
    expect(streamed('A. B. C. D.', { max: 2 }).drafts.some((d) => d.includes('C'))).toBe(false)
  })

  it('hostile answers stay bounded and clean', () => {
    const long = `${'word '.repeat(600)}end.`
    const { drafts, line } = streamed(long, { limit: 200 })
    expect(line.length).toBeLessThanOrEqual(200)
    expect(line.endsWith('…')).toBe(true)
    expect(drafts.every((d) => d.length < 200)).toBe(true)
    expect(spokenLine('**Open bold that never closes')).toBe('**Open bold that never closes**')
    expect(spokenLine('```js\nrm -rf\n```\nSafe words.')).toBe('Safe words.')
    expect(spokenLine('   \n\n  ')).toBe('')
    expect(spokenLine('[[action: only a tail]]')).toBe('')
  })
})

describe('no link in a talk', () => {
  it('a markdown link keeps its label, a bare address is dropped: in a line and in a telling', () => {
    expect(spokenLine('Your sign-in expired. [Sign in again](https://login.example.net/x) to keep going.')).toBe('Your sign-in expired. Sign in again to keep going.')
    expect(spokenLine('It is live at https://shop.example.net/new, have a look.')).toBe('It is live at , have a look.')
    expect(spokenLine('See <https://example.net> or www.example.net/a.')).toBe('See or .')
    expect(parseTelling('All good\n\nWe fixed it. [Check here](http://example.net/claim) or at https://example.net.')).toEqual({ headline: 'All good', text: 'We fixed it. Check here or at .' })
    expect(parseTelling('See [the page](https://example.net)\n\nDone.').headline).toBe('See the page')
    // Brackets that are no link stay.
    expect(spokenLine('The request is marked [open] and rows[0] is empty.')).toBe('The request is marked [open] and rows[0] is empty.')
    expect(unlinked('A picture: ![shot](https://example.net/a.png).')).toBe('A picture: shot.')
  })

  it('while it is written, a link or an address never shows half, and what shows only grows', () => {
    for (const raw of [
      'Your sign-in expired. [Sign in again](https://login.example.net/x) to keep going. Then it works.',
      'It is live at https://shop.example.net/new.html, have a look. The request is [open] still.',
      'See www.example.net/a.b. That is all (http://example.net).',
    ]) {
      const { drafts, line } = streamed(raw)
      expect(growsOnly(drafts), raw).toBe(true)
      expect(drafts.some((d) => /https?:|www\.|\]\(|example/.test(d)), raw).toBe(false)
      expect(line.startsWith(drafts.at(-1)!.trimEnd()), raw).toBe(true)
      const told = fed(`Head\n\n${raw}`).map((p) => tellingDraft(p, { final: false }))
      expect(growsOnly(told), raw).toBe(true)
      expect(told.some((d) => /https?:|www\.|\]\(|example/.test(d)), raw).toBe(false)
    }
  })
})

describe('a telling', () => {
  it('the first line is the headline, then a blank line, then the text', () => {
    expect(parseTelling('All good\n\nWe **fixed** the thing. It works now.')).toEqual({ headline: 'All good', text: 'We **fixed** the thing. It works now.' })
    // Written a little off: a heading mark, bold around the headline, one line break only, labels, quotes, an emoji.
    expect(parseTelling('# **All good** 🎉\nWe **fixed** it.')).toEqual({ headline: 'All good', text: 'We **fixed** it.' })
    expect(parseTelling('Headline: "All good"\n\n\n\nText: We fixed it.\n\nNothing is wanted from you.')).toEqual({ headline: 'All good', text: 'We fixed it.\n\nNothing is wanted from you.' })
    // One paragraph only: its first sentence is the headline.
    expect(parseTelling('All good. We fixed it. It works.')).toEqual({ headline: 'All good.', text: 'We fixed it. It works.' })
    expect(parseTelling('All good')).toEqual({ headline: 'All good', text: '' })
    expect(() => parseTelling('  \n ')).toThrow()
    expect(parseTelling(`${'h'.repeat(300)}\n\ntext`).headline.length).toBeLessThanOrEqual(110)
    expect(parseTelling(`Head\n\n${'word '.repeat(900)}`, { limit: 300 }).text.length).toBeLessThanOrEqual(300)
  })

  it('its draft only ever grows, in the form the telling lands in', () => {
    for (const raw of ['# **All good**\nWe **fixed** the thing.\n\n\nIt works now.', '**Words no longer jump**\n\nReplies now *flow*. Nothing is wanted from you.', 'One line only']) {
      const drafts = fed(raw).map((p) => tellingDraft(p, { final: false }))
      expect(growsOnly(drafts), raw).toBe(true)
      expect(drafts.every((d) => !/^[#*\s]/.test(d))).toBe(true)
      const t = parseTelling(raw)
      expect(`${t.headline}${t.text ? `\n\n${t.text}` : ''}`.startsWith(drafts.at(-1)!.trimEnd())).toBe(true)
    }
    expect(tellingDraft('All good\nWe fixed', { final: false })).toBe('All good\n\nWe fixed')
  })
})
