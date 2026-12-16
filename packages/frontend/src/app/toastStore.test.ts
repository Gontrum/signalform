import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useToastStore } from './toastStore'

const info = { message: 'Added to queue', variant: 'info' } as const
const failure = { message: 'Could not add to queue', variant: 'error' } as const

describe('toastStore', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    setActivePinia(createPinia())
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('starts without a toast and without a timer', () => {
    const store = useToastStore()

    expect(store.current).toBeUndefined()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('shows the toast for 5000 ms', () => {
    const store = useToastStore()
    store.show(info)

    vi.advanceTimersByTime(4999)
    expect(store.current).toMatchObject(info)

    vi.advanceTimersByTime(1)
    expect(store.current).toBeUndefined()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('replaces the previous toast and restarts the timer', () => {
    const store = useToastStore()
    store.show(info)
    vi.advanceTimersByTime(4000)

    store.show(failure)
    expect(store.current).toMatchObject(failure)
    expect(vi.getTimerCount()).toBe(1)

    vi.advanceTimersByTime(4999)
    expect(store.current).toMatchObject(failure)
    vi.advanceTimersByTime(1)
    expect(store.current).toBeUndefined()
  })

  it('gives a repeated message a new id, so it is announced again', () => {
    const store = useToastStore()
    store.show(info)
    const firstId = store.current?.id

    store.show(info)

    expect(store.current?.id).not.toBe(firstId)
  })

  it('waits while paused and runs the full time again after resume', () => {
    const store = useToastStore()
    store.show(info)
    vi.advanceTimersByTime(4000)

    store.pause()
    expect(vi.getTimerCount()).toBe(0)
    vi.advanceTimersByTime(60_000)
    expect(store.current).toMatchObject(info)

    store.resume()
    vi.advanceTimersByTime(4999)
    expect(store.current).toMatchObject(info)
    vi.advanceTimersByTime(1)
    expect(store.current).toBeUndefined()
  })

  it('starts the timer of a toast that replaces a paused one', () => {
    const store = useToastStore()
    store.show(info)
    store.pause()

    store.show(failure)

    vi.advanceTimersByTime(5000)
    expect(store.current).toBeUndefined()
  })

  it('leaves no timer after dismiss, and resume does not start one', () => {
    const store = useToastStore()
    store.show(info)

    store.dismiss()
    expect(store.current).toBeUndefined()
    expect(vi.getTimerCount()).toBe(0)

    store.resume()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('runs the action once and closes the toast', () => {
    const store = useToastStore()
    const run = vi.fn()
    store.show({ ...info, action: { label: 'Undo', run } })

    store.runAction()
    store.runAction()

    expect(run).toHaveBeenCalledTimes(1)
    expect(store.current).toBeUndefined()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('keeps a toast that the action itself shows', () => {
    const store = useToastStore()
    store.show({ ...info, action: { label: 'Undo', run: () => store.show(failure) } })

    store.runAction()

    expect(store.current).toMatchObject(failure)
    expect(vi.getTimerCount()).toBe(1)
  })
})
