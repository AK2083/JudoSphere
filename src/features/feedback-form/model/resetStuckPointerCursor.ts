/**
 * Clears a browser-stuck non-default cursor after an element under the pointer
 * unmounts (e.g. feedback panel closes on save). Keeps `cursor: default` on
 * `html`/`body` until the next pointer move, then removes the override.
 * @param target
 */
export function resetStuckPointerCursor(
  target: Pick<Document, 'documentElement'> & { body: HTMLElement } = document
): void {
  const root = target.documentElement
  const body = target.body
  root.style.cursor = 'default'
  body.style.cursor = 'default'

  const clear = (): void => {
    root.style.removeProperty('cursor')
    body.style.removeProperty('cursor')
    window.removeEventListener('pointermove', clear, true)
  }

  window.removeEventListener('pointermove', clear, true)
  window.addEventListener('pointermove', clear, true)
}
