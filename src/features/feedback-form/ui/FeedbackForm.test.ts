import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'

import { createI18n } from '@shared/api'
import { LanguageCode } from '@shared/lib'

import { feedbackFormDe, feedbackFormEn } from '../i18n'
import { FEEDBACK_NOTES_MAX_LENGTH } from '../model/notesLimits'
import FeedbackForm from './FeedbackForm.vue'

const fetchKnownFingerprint = vi.hoisted(() => vi.fn())
const sanitizeAttachedLogExtract = vi.hoisted(() => vi.fn())
const saveFeedbackDraft = vi.hoisted(() => vi.fn())
const sendFeedbackDraft = vi.hoisted(() => vi.fn())

vi.mock('../api/fetchKnownFingerprint', () => ({
  fetchKnownFingerprint
}))

vi.mock('../api/sanitizeAttachedLogExtract', () => ({
  sanitizeAttachedLogExtract
}))

vi.mock('../api/saveFeedbackDraft', () => ({
  saveFeedbackDraft
}))

vi.mock('../api/sendFeedbackDraft', () => ({
  sendFeedbackDraft
}))

function mountForm(
  props: {
    fingerprint?: string | null
    initialNotes?: string
    logExcerptRaw?: string | null
    knownStatusOverride?: 'new' | 'known' | 'in_progress' | null
    initialKind?: 'bug' | 'feature_request'
    online?: boolean
  } = {},
  locale: LanguageCode = LanguageCode.EN
) {
  const i18n = createI18n({
    legacy: false,
    locale,
    fallbackLocale: LanguageCode.EN,
    messages: {
      de: { feedbackForm: feedbackFormDe },
      en: { feedbackForm: feedbackFormEn }
    }
  })

  return mount(FeedbackForm, {
    props: { online: true, ...props },
    global: {
      plugins: [i18n]
    }
  })
}

describe('FeedbackForm', () => {
  it('renders English labels, help text, and accepts notes', async () => {
    const wrapper = mountForm({ knownStatusOverride: null })

    expect(wrapper.get('#feedback-form-title').text()).toBe(feedbackFormEn.title)
    expect(wrapper.text()).toContain(feedbackFormEn.description)
    expect(wrapper.get('[data-testid="feedback-form-kind-bug"]').text()).toBe(
      feedbackFormEn.kindBug
    )
    expect(wrapper.text()).toContain(feedbackFormEn.notesLabel)
    expect(wrapper.text()).toContain(feedbackFormEn.notesHelp)
    expect(wrapper.text()).toContain(feedbackFormEn.knownStatusLabel)
    expect(wrapper.text()).toContain(feedbackFormEn.attachmentLabel)
    expect(wrapper.get('[role="status"]').text()).toContain(feedbackFormEn.knownStatusNew)

    expect(wrapper.get('[data-testid="feedback-form-notes-count"]').text()).toBe(
      `0 / ${FEEDBACK_NOTES_MAX_LENGTH}`
    )

    await wrapper.get('#feedback-form-notes').setValue('Assigning mats on court 2')
    expect((wrapper.get('#feedback-form-notes').element as HTMLTextAreaElement).value).toBe(
      'Assigning mats on court 2'
    )
    expect(wrapper.get('[data-testid="feedback-form-notes-count"]').text()).toBe(
      `25 / ${FEEDBACK_NOTES_MAX_LENGTH}`
    )
    expect(
      (wrapper.get('#feedback-form-notes').element as HTMLTextAreaElement).getAttribute('maxlength')
    ).toBe(String(FEEDBACK_NOTES_MAX_LENGTH))

    wrapper.unmount()
  })

  it('renders German labels and known-status copy', () => {
    const wrapper = mountForm(
      { fingerprint: 'fp-a', knownStatusOverride: 'known' },
      LanguageCode.DE
    )

    expect(wrapper.get('#feedback-form-title').text()).toBe(feedbackFormDe.title)
    expect(wrapper.text()).toContain(feedbackFormDe.notesHelp)
    expect(wrapper.text()).toContain(feedbackFormDe.knownStatusKnown)
    expect(wrapper.get('[data-known-status]').attributes('data-known-status')).toBe('known')

    wrapper.unmount()
  })

  it('shows none when opened without a fingerprint', () => {
    const wrapper = mountForm()

    expect(wrapper.text()).toContain(feedbackFormEn.knownStatusNone)
    expect(wrapper.get('[data-known-status]').attributes('data-known-status')).toBe('none')

    wrapper.unmount()
  })

  it('loads known status from the host when no override is provided', async () => {
    fetchKnownFingerprint.mockReset()
    fetchKnownFingerprint.mockResolvedValue({
      fingerprint: 'fp-host',
      status: 'in_progress',
      remoteRef: null,
      notes: null,
      createdAt: 't0',
      updatedAt: 't1'
    })

    const wrapper = mountForm({ fingerprint: 'fp-host' })

    await vi.waitFor(() => expect(wrapper.text()).toContain(feedbackFormEn.knownStatusInProgress))
    expect(fetchKnownFingerprint).toHaveBeenCalledWith('fp-host')
    expect(wrapper.find('[data-testid="feedback-form-remote-ref"]').exists()).toBe(false)

    wrapper.unmount()
  })

  it('shows local remoteRef after host cache load and after refreshKnownStatus', async () => {
    fetchKnownFingerprint.mockReset()
    fetchKnownFingerprint
      .mockResolvedValueOnce({
        fingerprint: 'fp-host',
        status: 'known',
        remoteRef: null,
        notes: null,
        createdAt: 't0',
        updatedAt: 't1'
      })
      .mockResolvedValueOnce({
        fingerprint: 'fp-host',
        status: 'in_progress',
        remoteRef: '87',
        notes: null,
        createdAt: 't0',
        updatedAt: 't2'
      })

    const wrapper = mountForm({ fingerprint: 'fp-host' })

    await vi.waitFor(() => expect(wrapper.text()).toContain(feedbackFormEn.knownStatusKnown))
    expect(wrapper.find('[data-testid="feedback-form-remote-ref"]').exists()).toBe(false)

    await (wrapper.vm as { refreshKnownStatus: () => Promise<void> }).refreshKnownStatus()

    await vi.waitFor(() => expect(wrapper.text()).toContain(feedbackFormEn.knownStatusInProgress))
    expect(wrapper.get('[data-testid="feedback-form-remote-ref"]').text()).toContain('87')

    wrapper.unmount()
  })

  it('seeds initial notes', () => {
    const wrapper = mountForm({
      initialNotes: 'After crash recovery',
      knownStatusOverride: null
    })

    expect((wrapper.get('#feedback-form-notes').element as HTMLTextAreaElement).value).toBe(
      'After crash recovery'
    )

    wrapper.unmount()
  })

  it('keeps the caret on right-click so paste does not replace the whole word', async () => {
    const wrapper = mountForm({
      initialNotes: 'Assigning mats',
      knownStatusOverride: null
    })
    const notes = wrapper.get('#feedback-form-notes')
    const el = notes.element as HTMLTextAreaElement

    el.focus()
    el.setSelectionRange(4, 4)
    await notes.trigger('mousedown', { button: 2 })

    el.setSelectionRange(0, 9)
    await notes.trigger('contextmenu')
    await Promise.resolve()

    expect(el.selectionStart).toBe(4)
    expect(el.selectionEnd).toBe(4)

    el.setSelectionRange(2, 6)
    await notes.trigger('mousedown', { button: 2 })
    el.setSelectionRange(0, 9)
    await notes.trigger('contextmenu')
    await Promise.resolve()
    expect(el.selectionStart).toBe(0)
    expect(el.selectionEnd).toBe(9)

    el.setSelectionRange(1, 1)
    await notes.trigger('mousedown', { button: 0 })
    el.setSelectionRange(0, 9)
    await notes.trigger('contextmenu')
    await Promise.resolve()
    expect(el.selectionStart).toBe(0)
    expect(el.selectionEnd).toBe(9)

    wrapper.unmount()
  })

  it('prevents native form submit without uploading', async () => {
    const wrapper = mountForm({ knownStatusOverride: null })

    await wrapper.get('form').trigger('submit')

    expect(wrapper.text()).toContain(feedbackFormEn.knownStatusNew)

    wrapper.unmount()
  })

  it('shows a missing-extract error when attach is pressed without log data', async () => {
    sanitizeAttachedLogExtract.mockReset()

    const wrapper = mountForm({ knownStatusOverride: null, initialNotes: 'notes' })

    await wrapper.get('button.feedback-form__button--secondary').trigger('click')

    await vi.waitFor(() =>
      expect(
        (wrapper.get('[data-testid="feedback-form-attachment-status"]').element as HTMLInputElement)
          .value
      ).toBe(feedbackFormEn.attachmentMissing)
    )
    expect(sanitizeAttachedLogExtract).not.toHaveBeenCalled()
    expect(wrapper.get('[data-attachment-state]').attributes('data-attachment-state')).toBe('error')
    expect(wrapper.find('[data-testid="feedback-form-attachment-ready"]').exists()).toBe(false)

    wrapper.unmount()
  })

  it('auto-attaches when logExcerptRaw is provided and shows the excerpt preview', async () => {
    sanitizeAttachedLogExtract.mockReset()
    sanitizeAttachedLogExtract.mockResolvedValue('{"ok":true}')

    const wrapper = mountForm({
      knownStatusOverride: null,
      logExcerptRaw: '{"secret":"x"}'
    })

    await vi.waitFor(() =>
      expect(wrapper.get('[data-attachment-state]').attributes('data-attachment-state')).toBe(
        'attached'
      )
    )
    expect(sanitizeAttachedLogExtract).toHaveBeenCalledWith('{"secret":"x"}')
    expect(
      (wrapper.get('[data-testid="feedback-form-attachment-status"]').element as HTMLInputElement)
        .value
    ).toBe('{"ok":true}')
    expect(wrapper.find('[data-testid="feedback-form-attachment-ready"]').exists()).toBe(false)

    wrapper.unmount()
  })

  it('keeps send inert until notes and an attached extract exist', async () => {
    sanitizeAttachedLogExtract.mockReset()
    sanitizeAttachedLogExtract.mockResolvedValue('{"ok":true}')

    const wrapper = mountForm({ knownStatusOverride: null })

    expect(wrapper.get('[data-testid="feedback-form-send"]').classes()).toContain(
      'feedback-form__button--inert'
    )
    expect(wrapper.get('[data-testid="feedback-form-send"]').attributes('aria-disabled')).toBe(
      'true'
    )

    await wrapper.get('#feedback-form-notes').setValue('pool sheet')
    expect(wrapper.get('[data-testid="feedback-form-send"]').classes()).toContain(
      'feedback-form__button--inert'
    )

    wrapper.unmount()

    const ready = mountForm({
      knownStatusOverride: null,
      initialNotes: 'pool sheet',
      logExcerptRaw: '{"secret":"x"}'
    })

    await vi.waitFor(() =>
      expect(ready.get('[data-testid="feedback-form-send"]').classes()).not.toContain(
        'feedback-form__button--inert'
      )
    )
    expect(ready.get('[data-testid="feedback-form-send"]').attributes('aria-disabled')).toBe(
      'false'
    )

    ready.unmount()
  })

  it('disables send while offline even when fields are ready', async () => {
    const wrapper = mountForm({
      knownStatusOverride: null,
      initialKind: 'feature_request',
      online: false
    })
    await wrapper.get('[data-testid="feedback-form-feature-title"]').setValue('Queue')
    await wrapper.get('[data-testid="feedback-form-feature-description"]').setValue('Desc')

    expect(
      (wrapper.get('[data-testid="feedback-form-send"]').element as HTMLButtonElement).disabled
    ).toBe(true)
    expect(wrapper.get('[data-testid="feedback-form-send-offline"]').text()).toBe(
      feedbackFormEn.sendUnavailableOffline
    )

    wrapper.unmount()
  })

  it('tracks browser online/offline when no online prop is passed', async () => {
    const onlineSpy = vi.spyOn(navigator, 'onLine', 'get')
    onlineSpy.mockReturnValue(true)

    const i18n = createI18n({
      legacy: false,
      locale: LanguageCode.EN,
      fallbackLocale: LanguageCode.EN,
      messages: {
        de: { feedbackForm: feedbackFormDe },
        en: { feedbackForm: feedbackFormEn }
      }
    })
    const wrapper = mount(FeedbackForm, {
      props: { knownStatusOverride: null, initialKind: 'feature_request' },
      global: { plugins: [i18n] }
    })

    await wrapper.get('[data-testid="feedback-form-feature-title"]').setValue('Queue')
    await wrapper.get('[data-testid="feedback-form-feature-description"]').setValue('Desc')
    expect(wrapper.find('[data-testid="feedback-form-send-offline"]').exists()).toBe(false)

    onlineSpy.mockReturnValue(false)
    window.dispatchEvent(new Event('offline'))
    await vi.waitFor(() =>
      expect(wrapper.find('[data-testid="feedback-form-send-offline"]').exists()).toBe(true)
    )

    onlineSpy.mockReturnValue(true)
    window.dispatchEvent(new Event('online'))
    await vi.waitFor(() =>
      expect(wrapper.find('[data-testid="feedback-form-send-offline"]').exists()).toBe(false)
    )

    wrapper.unmount()
    onlineSpy.mockRestore()
  })

  it('ignores send clicks while fields are incomplete or attaching', async () => {
    sendFeedbackDraft.mockReset()
    const wrapper = mountForm({
      knownStatusOverride: null,
      initialKind: 'feature_request'
    })

    await wrapper.get('[data-testid="feedback-form-send"]').trigger('click')
    expect(sendFeedbackDraft).not.toHaveBeenCalled()

    let resolveSanitize: ((value: string) => void) | undefined
    sanitizeAttachedLogExtract.mockReset()
    sanitizeAttachedLogExtract.mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          resolveSanitize = resolve
        })
    )

    const bug = mountForm({
      knownStatusOverride: null,
      initialNotes: 'pool',
      logExcerptRaw: '{"pending":true}'
    })
    await vi.waitFor(() =>
      expect(bug.get('[data-attachment-state]').attributes('data-attachment-state')).toBe(
        'attaching'
      )
    )
    await bug.get('[data-testid="feedback-form-send"]').trigger('click')
    expect(sendFeedbackDraft).not.toHaveBeenCalled()
    resolveSanitize?.('{"ok":true}')
    bug.unmount()
    wrapper.unmount()
  })

  it('switches back to the bug tab from feature request', async () => {
    const wrapper = mountForm({
      knownStatusOverride: null,
      initialKind: 'feature_request'
    })
    expect(
      wrapper.get('[data-testid="feedback-form-kind-feature"]').attributes('aria-selected')
    ).toBe('true')

    await wrapper.get('[data-testid="feedback-form-kind-bug"]').trigger('click')
    expect(wrapper.get('[data-testid="feedback-form-kind-bug"]').attributes('aria-selected')).toBe(
      'true'
    )
    expect(wrapper.get('[data-testid="feedback-form-panel-bug"]').isVisible()).toBe(true)

    wrapper.unmount()
  })

  it('shows attachment error when sanitize fails', async () => {
    sanitizeAttachedLogExtract.mockReset()
    sanitizeAttachedLogExtract.mockRejectedValue(new Error('sanitize failed'))

    const wrapper = mountForm({
      knownStatusOverride: null,
      logExcerptRaw: '{"pin":"1"}'
    })

    await wrapper.get('button.feedback-form__button--secondary').trigger('click')

    await vi.waitFor(() =>
      expect(
        (wrapper.get('[data-testid="feedback-form-attachment-status"]').element as HTMLInputElement)
          .value
      ).toBe(feedbackFormEn.attachmentError)
    )
    expect(wrapper.get('[data-attachment-state]').attributes('data-attachment-state')).toBe('error')

    wrapper.unmount()
  })

  it('shows attaching status while sanitize is in flight', async () => {
    let resolveSanitize: ((value: string) => void) | undefined
    sanitizeAttachedLogExtract.mockReset()
    sanitizeAttachedLogExtract.mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          resolveSanitize = resolve
        })
    )

    const wrapper = mountForm({
      knownStatusOverride: null,
      logExcerptRaw: '{"pending":true}'
    })

    await vi.waitFor(() =>
      expect(
        (wrapper.get('[data-testid="feedback-form-attachment-status"]').element as HTMLInputElement)
          .value
      ).toBe(feedbackFormEn.attachmentAttaching)
    )

    resolveSanitize?.('{"ok":true}')
    await vi.waitFor(() =>
      expect(
        (wrapper.get('[data-testid="feedback-form-attachment-status"]').element as HTMLInputElement)
          .value
      ).toBe('{"ok":true}')
    )

    wrapper.unmount()
  })

  it('switches to feature-request fields and validates before send', async () => {
    saveFeedbackDraft.mockReset()
    saveFeedbackDraft.mockResolvedValue(undefined)
    sendFeedbackDraft.mockReset()
    sendFeedbackDraft.mockResolvedValue({
      status: 'sent',
      httpStatus: 200,
      fingerprint: '',
      cacheStatus: 'new',
      remoteRef: null
    })

    const wrapper = mountForm({ knownStatusOverride: null, initialKind: 'bug' })

    await wrapper.get('[data-testid="feedback-form-kind-feature"]').trigger('click')
    expect(wrapper.get('[data-testid="feedback-form-panel-feature"]').isVisible()).toBe(true)
    expect(wrapper.get('[data-testid="feedback-form-send"]').classes()).toContain(
      'feedback-form__button--inert'
    )

    await wrapper.get('[data-testid="feedback-form-feature-title"]').setValue('Queue on LAN')
    await wrapper
      .get('[data-testid="feedback-form-feature-description"]')
      .setValue('Read-only queue view on registration-desk clients.')

    expect(wrapper.get('[data-testid="feedback-form-send"]').classes()).not.toContain(
      'feedback-form__button--inert'
    )
    await wrapper.get('[data-testid="feedback-form-send"]').trigger('click')

    await vi.waitFor(() => expect(sendFeedbackDraft).toHaveBeenCalled())
    expect(saveFeedbackDraft).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'feature_request',
        title: 'Queue on LAN',
        description: 'Read-only queue view on registration-desk clients.',
        status: 'ready'
      })
    )
    await vi.waitFor(() =>
      expect(wrapper.emitted('draftSent')?.[0]?.[0]).toEqual(
        expect.objectContaining({ kind: 'feature_request', draftId: expect.any(String) })
      )
    )

    wrapper.unmount()
  })

  it('sends a feature request and emits draftSent on success', async () => {
    saveFeedbackDraft.mockReset()
    saveFeedbackDraft.mockResolvedValue(undefined)
    sendFeedbackDraft.mockReset()
    sendFeedbackDraft.mockResolvedValue({
      status: 'sent',
      httpStatus: 200,
      fingerprint: '',
      cacheStatus: 'new',
      remoteRef: '9'
    })

    const wrapper = mountForm({ knownStatusOverride: null, initialKind: 'feature_request' })
    await wrapper.get('[data-testid="feedback-form-feature-title"]').setValue('Queue')
    await wrapper
      .get('[data-testid="feedback-form-feature-description"]')
      .setValue('LAN registration queue')

    await wrapper.get('[data-testid="feedback-form-send"]').trigger('click')

    await vi.waitFor(() => expect(sendFeedbackDraft).toHaveBeenCalled())
    expect(saveFeedbackDraft).toHaveBeenCalled()
    await vi.waitFor(() =>
      expect(wrapper.emitted('draftSent')?.[0]?.[0]).toEqual(
        expect.objectContaining({ kind: 'feature_request', draftId: expect.any(String) })
      )
    )

    wrapper.unmount()
  })

  it('shows offline skip copy when send is skipped', async () => {
    saveFeedbackDraft.mockReset()
    saveFeedbackDraft.mockResolvedValue(undefined)
    sendFeedbackDraft.mockReset()
    sendFeedbackDraft.mockResolvedValue({ status: 'skipped', reason: 'offline' })

    const wrapper = mountForm({ knownStatusOverride: null, initialKind: 'feature_request' })
    await wrapper.get('[data-testid="feedback-form-feature-title"]').setValue('Queue')
    await wrapper.get('[data-testid="feedback-form-feature-description"]').setValue('Desc')
    await wrapper.get('[data-testid="feedback-form-send"]').trigger('click')

    await vi.waitFor(() =>
      expect(wrapper.get('[data-testid="feedback-form-send-skipped-offline"]').text()).toBe(
        feedbackFormEn.sendSkippedOffline
      )
    )
    expect(wrapper.emitted('draftSent')).toBeUndefined()

    wrapper.unmount()
  })

  it('shows not-allowed and error copy for failed sends', async () => {
    saveFeedbackDraft.mockReset()
    saveFeedbackDraft.mockResolvedValue(undefined)
    sendFeedbackDraft.mockReset()
    sendFeedbackDraft.mockResolvedValueOnce({ status: 'skipped', reason: 'send_not_allowed' })

    const wrapper = mountForm({ knownStatusOverride: null, initialKind: 'feature_request' })
    await wrapper.get('[data-testid="feedback-form-feature-title"]').setValue('Queue')
    await wrapper.get('[data-testid="feedback-form-feature-description"]').setValue('Desc')
    await wrapper.get('[data-testid="feedback-form-send"]').trigger('click')
    await vi.waitFor(() =>
      expect(wrapper.get('[data-testid="feedback-form-send-skipped-not-allowed"]').text()).toBe(
        feedbackFormEn.sendSkippedNotAllowed
      )
    )

    sendFeedbackDraft.mockRejectedValueOnce(new Error('report intake HTTP 503: down'))
    await wrapper.get('[data-testid="feedback-form-send"]').trigger('click')
    await vi.waitFor(() =>
      expect(wrapper.get('[data-testid="feedback-form-send-error-network"]').text()).toBe(
        feedbackFormEn.sendErrorNetwork
      )
    )

    sendFeedbackDraft.mockRejectedValueOnce(new Error('JUDOSPHERE_SUPABASE_URL is not set'))
    await wrapper.get('[data-testid="feedback-form-send"]').trigger('click')
    await vi.waitFor(() =>
      expect(wrapper.get('[data-testid="feedback-form-send-error-config"]').text()).toBe(
        feedbackFormEn.sendErrorConfig
      )
    )

    sendFeedbackDraft.mockRejectedValueOnce(new Error('db locked'))
    await wrapper.get('[data-testid="feedback-form-send"]').trigger('click')
    await vi.waitFor(() =>
      expect(wrapper.get('[data-testid="feedback-form-send-error"]').text()).toBe(
        feedbackFormEn.sendError
      )
    )

    wrapper.unmount()
  })

  it('sends after syncing DOM values on pointerdown when Vue state lagged the last keystroke', async () => {
    saveFeedbackDraft.mockReset()
    saveFeedbackDraft.mockResolvedValue(undefined)
    sendFeedbackDraft.mockReset()
    sendFeedbackDraft.mockResolvedValue({
      status: 'sent',
      httpStatus: 200,
      fingerprint: '',
      cacheStatus: 'new',
      remoteRef: null
    })

    const wrapper = mountForm({ knownStatusOverride: null, initialKind: 'feature_request' })
    await wrapper.get('[data-testid="feedback-form-feature-title"]').setValue('Queue on LAN')

    const description = wrapper.get('[data-testid="feedback-form-feature-description"]')
      .element as HTMLTextAreaElement
    description.value = 'Read-only queue for registration desks.'

    expect(wrapper.get('[data-testid="feedback-form-send"]').classes()).toContain(
      'feedback-form__button--inert'
    )

    await wrapper.get('[data-testid="feedback-form-send"]').trigger('pointerdown')
    await wrapper.get('[data-testid="feedback-form-send"]').trigger('click')

    await vi.waitFor(() => expect(sendFeedbackDraft).toHaveBeenCalled())
    expect(saveFeedbackDraft).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'feature_request',
        title: 'Queue on LAN',
        description: 'Read-only queue for registration desks.',
        status: 'ready'
      })
    )

    wrapper.unmount()
  })
})
