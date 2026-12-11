import { afterEach, describe, expect, it, vi } from 'vitest'

import { resetStuckPointerCursor } from './resetStuckPointerCursor'

describe('resetStuckPointerCursor', () => {
  afterEach(() => {
    document.documentElement.style.removeProperty('cursor')
    document.body.style.removeProperty('cursor')
  })

  it('forces default cursor until the next pointer move', () => {
    const addSpy = vi.spyOn(window, 'addEventListener')
    const removeSpy = vi.spyOn(window, 'removeEventListener')

    resetStuckPointerCursor()

    expect(document.documentElement.style.cursor).toBe('default')
    expect(document.body.style.cursor).toBe('default')
    expect(addSpy).toHaveBeenCalledWith('pointermove', expect.any(Function), true)

    window.dispatchEvent(new Event('pointermove'))

    expect(document.documentElement.style.cursor).toBe('')
    expect(document.body.style.cursor).toBe('')
    expect(removeSpy).toHaveBeenCalledWith('pointermove', expect.any(Function), true)

    addSpy.mockRestore()
    removeSpy.mockRestore()
  })
})
