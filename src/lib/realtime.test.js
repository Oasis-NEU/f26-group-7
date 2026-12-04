import { describe, expect, it, vi } from 'vitest'
import { afterDrop } from './realtime'

describe('afterDrop', () => {
  it('reloads when a channel comes back after a drop, not when it first starts', () => {
    const reload = vi.fn()
    const status = afterDrop(reload)
    status('SUBSCRIBED')
    expect(reload).not.toHaveBeenCalled()
    status('CHANNEL_ERROR')
    status('TIMED_OUT')
    status('SUBSCRIBED')
    expect(reload).toHaveBeenCalledTimes(1)
    status('SUBSCRIBED')
    expect(reload).toHaveBeenCalledTimes(1)
  })
})
