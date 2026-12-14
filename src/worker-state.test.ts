import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Snapshot } from '../shared/api.ts'
import { tellWorker } from './worker-state'

const snap = (status: string) => ({ sessions: [{ id: 's1', status }], relay: undefined }) as unknown as Snapshot

describe('the service worker hears the sessions’ states', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('only when they change, not on every snapshot', () => {
    const worker = { postMessage: vi.fn() }
    vi.stubGlobal('navigator', { serviceWorker: { controller: worker } })
    for (let i = 0; i < 100; i++) tellWorker(snap('working'))
    expect(worker.postMessage).toHaveBeenCalledTimes(1)
    tellWorker(snap('idle'))
    expect(worker.postMessage).toHaveBeenCalledTimes(2)
    expect(worker.postMessage.mock.calls[1][0]).toMatchObject({ type: 'notification-state', sessions: [{ id: 's1', status: 'idle' }] })
  })

  it('again when another worker took over', () => {
    const next = { postMessage: vi.fn() }
    vi.stubGlobal('navigator', { serviceWorker: { controller: next } })
    tellWorker(snap('idle'))
    expect(next.postMessage).toHaveBeenCalledTimes(1)
  })
})
