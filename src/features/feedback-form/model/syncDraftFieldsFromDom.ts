/**
 * Copies live DOM field values into setters when the corresponding element exists.
 * @param input
 * @param input.notesEl
 * @param input.titleEl
 * @param input.descriptionEl
 * @param input.setNotes
 * @param input.setTitle
 * @param input.setDescription
 */
export function syncDraftFieldsFromDom(input: {
  notesEl: HTMLTextAreaElement | null | undefined
  titleEl: HTMLInputElement | null | undefined
  descriptionEl: HTMLTextAreaElement | null | undefined
  setNotes: (value: string) => void
  setTitle: (value: string) => void
  setDescription: (value: string) => void
}): void {
  if (input.notesEl) {
    input.setNotes(input.notesEl.value)
  }
  if (input.titleEl) {
    input.setTitle(input.titleEl.value)
  }
  if (input.descriptionEl) {
    input.setDescription(input.descriptionEl.value)
  }
}
