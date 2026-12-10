import { describe, expect, it, vi } from 'vitest'

import { syncDraftFieldsFromDom } from './syncDraftFieldsFromDom'

describe('syncDraftFieldsFromDom', () => {
  it('copies values from present elements and skips missing ones', () => {
    const setNotes = vi.fn()
    const setTitle = vi.fn()
    const setDescription = vi.fn()

    syncDraftFieldsFromDom({
      notesEl: null,
      titleEl: null,
      descriptionEl: null,
      setNotes,
      setTitle,
      setDescription
    })
    expect(setNotes).not.toHaveBeenCalled()
    expect(setTitle).not.toHaveBeenCalled()
    expect(setDescription).not.toHaveBeenCalled()

    const notesEl = document.createElement('textarea')
    notesEl.value = 'notes'
    const titleEl = document.createElement('input')
    titleEl.value = 'title'
    const descriptionEl = document.createElement('textarea')
    descriptionEl.value = 'description'

    syncDraftFieldsFromDom({
      notesEl,
      titleEl,
      descriptionEl,
      setNotes,
      setTitle,
      setDescription
    })
    expect(setNotes).toHaveBeenCalledWith('notes')
    expect(setTitle).toHaveBeenCalledWith('title')
    expect(setDescription).toHaveBeenCalledWith('description')
  })
})
