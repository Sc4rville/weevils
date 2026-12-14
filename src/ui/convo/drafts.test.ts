// @vitest-environment happy-dom
// The words being written, fed by the stream's deltas and the snapshots (src/ui/convo/drafts.ts).
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, describe, expect, it } from 'vitest'
import { applyDelta, applyDraftEvent, freshest, heldDraft, resetDrafts, syncDraft, syncSnapshot, useDraft } from './drafts'

beforeEach(() => resetDrafts())

describe('the deltas', () => {
  it('are taken when their base is the length the stream gave, or 0; a gap is refused', () => {
    expect(applyDelta({ k: 'main', base: 6, add: 'there ' })).toBe(false) // nothing held yet
    expect(applyDelta({ k: 'main', base: 0, add: 'Hello ' })).toBe(true)
    expect(applyDelta({ k: 'main', base: 6, add: 'there, ' })).toBe(true)
    expect(heldDraft('main')).toBe('Hello there, ')
    expect(applyDelta({ k: 'main', base: 20, add: 'lost ' })).toBe(false)
    expect(applyDelta({ k: 'main', base: 6, add: 'again ' })).toBe(false) // an old one
    expect(heldDraft('main')).toBe('Hello there, ')
    expect(applyDelta({ k: 'main', base: 0, add: 'Rewritten ' })).toBe(true)
    expect(heldDraft('main')).toBe('Rewritten ')
  })

  it('an event that is not one is ignored', () => {
    expect(applyDraftEvent('not json')).toBe(false)
    expect(applyDraftEvent(JSON.stringify({ k: 'main', base: -1, add: 'x' }))).toBe(false)
    expect(applyDraftEvent(JSON.stringify({ k: 'main', add: 'x' }))).toBe(false)
    expect(applyDraftEvent(JSON.stringify({ k: 'side:t1', base: 0, add: 'Looking ' }))).toBe(true)
    expect(heldDraft('side:t1')).toBe('Looking ')
  })
})

describe('the snapshot', () => {
  it('replaces what is held when longer or not leading to it; undefined ends it', () => {
    syncDraft('main', 'Hello')
    expect(heldDraft('main')).toBe('Hello')
    applyDelta({ k: 'main', base: 0, add: 'Hello there, ' })
    expect(heldDraft('main')).toBe('Hello there, ')
    syncDraft('main', 'Hello there') // older than the stream: kept
    expect(heldDraft('main')).toBe('Hello there, ')
    syncDraft('main', 'Hello there, I lo') // ahead: the word the stream holds back
    expect(heldDraft('main')).toBe('Hello there, I lo')
    // The stream's next delta still fits its own text, and passes the snapshot's.
    applyDelta({ k: 'main', base: 13, add: 'I ' })
    expect(heldDraft('main')).toBe('Hello there, I lo')
    applyDelta({ k: 'main', base: 15, add: 'look at ' })
    expect(heldDraft('main')).toBe('Hello there, I look at ')
    syncDraft('main', 'Something else')
    expect(heldDraft('main')).toBe('Something else')
    syncDraft('main', undefined)
    expect(heldDraft('main')).toBeUndefined()
  })

  it('a snapshot taken before a draft started, read after its first delta, does not stop the stream', () => {
    applyDelta({ k: 'main', base: 0, add: 'Hello ' })
    syncDraft('main', undefined)
    expect(heldDraft('main')).toBeUndefined()
    applyDelta({ k: 'main', base: 6, add: 'there ' })
    expect(heldDraft('main')).toBe('Hello there ')
  })

  it('a whole snapshot syncs weevboss, the side talks and the devil answer under way, and ends the others', () => {
    applyDelta({ k: 'side:gone', base: 0, add: 'Old ' })
    syncSnapshot({
      mainDraft: 'Hey',
      sideTalks: [{ id: 't1', at: 0, open: true, turns: [], draft: 'Looking' }],
      sessionTalks: [{ id: 't2', at: 0, open: true, turns: [], session: 's1' }],
      main: [{ id: 'd1', role: 'assistant', text: 'Old answer', at: 1, devil: true }, { id: 'd2', role: 'assistant', text: 'Under', at: 2, devil: true }],
      devil: { enabled: true, working: true },
    })
    expect([heldDraft('main'), heldDraft('side:t1'), heldDraft('side:t2'), heldDraft('devil:d2'), heldDraft('devil:d1'), heldDraft('side:gone')])
      .toEqual(['Hey', 'Looking', undefined, 'Under', undefined, undefined])
    syncSnapshot({ main: [], devil: { enabled: true, working: false } })
    expect([heldDraft('main'), heldDraft('side:t1'), heldDraft('devil:d2')]).toEqual([undefined, undefined, undefined])
  })
})

describe('what a bubble shows', () => {
  it('the freshest of the two when they agree; nothing when the snapshot has no draft', () => {
    expect(freshest('Hello there, ', 'Hello')).toBe('Hello there, ')
    expect(freshest('Hello', 'Hello there')).toBe('Hello there')
    expect(freshest(undefined, 'Hello')).toBe('Hello')
    expect(freshest('Hello', undefined)).toBeUndefined()
    expect(freshest('[[secret:ab12]] ', 'sk-ant')).toBe('[[secret:ab12]] ')
  })

  it('useDraft renders the words as each delta lands', () => {
    const host = document.createElement('div')
    const root = createRoot(host)
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    let renders = 0
    const Bubble = ({ k, snap }: { k: string; snap?: string }) => {
      renders++
      return createElement('p', null, useDraft(k, snap) ?? '-')
    }
    act(() => root.render(createElement('div', null, createElement(Bubble, { k: 'main', snap: 'Hey' }), createElement(Bubble, { k: 'side:t1', snap: 'Other' }))))
    expect(host.textContent).toBe('HeyOther')
    const before = renders
    act(() => { applyDelta({ k: 'main', base: 0, add: 'Hey there, ' }) })
    expect(host.textContent).toBe('Hey there, Other')
    expect(renders).toBe(before + 1) // only the bubble of that key
    act(() => { applyDelta({ k: 'main', base: 11, add: 'I look ' }) })
    expect(host.textContent).toBe('Hey there, I look Other')
    act(() => root.unmount())
  })
})
