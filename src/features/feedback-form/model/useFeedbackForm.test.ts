import { nextTick, ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { KnownFingerprint } from '@shared/api'

import translationKeys from '../i18n/keys'
import { FEEDBACK_NOTES_MAX_LENGTH } from './notesLimits'
import { resetLastFeedbackKindChoice } from './resolveDefaultFeedbackKind'
import { useFeedbackForm } from './useFeedbackForm'

function knownRow(status: KnownFingerprint['status'], fingerprint = 'fp-a'): KnownFingerprint {
  return {
    fingerprint,
    status,
    remoteRef: null,
    notes: null,
    createdAt: 't0',
    updatedAt: 't1'
  }
}

describe('useFeedbackForm', () => {
  beforeEach(() => {
    resetLastFeedbackKindChoice()
  })

  it('keeps notes editable and seeds initialNotes', () => {
    const form = useFeedbackForm({ initialNotes: 'mat assignment' })

    expect(form.notes.value).toBe('mat assignment')
    expect(form.notesMaxLength).toBe(FEEDBACK_NOTES_MAX_LENGTH)
    form.setNotes('weigh-in desk')
    expect(form.notes.value).toBe('weigh-in desk')
  })

  it('clamps notes to the maximum length', () => {
    const oversized = 'n'.repeat(FEEDBACK_NOTES_MAX_LENGTH + 40)
    const form = useFeedbackForm({ initialNotes: oversized })

    expect(form.notes.value).toHaveLength(FEEDBACK_NOTES_MAX_LENGTH)
    form.setNotes(`${oversized}!`)
    expect(form.notes.value).toHaveLength(FEEDBACK_NOTES_MAX_LENGTH)
  })

  it('shows none when no fingerprint is linked and does not call the loader', async () => {
    const load = vi.fn()
    const form = useFeedbackForm({ loadKnownFingerprint: load })

    await nextTick()
    await Promise.resolve()

    expect(load).not.toHaveBeenCalled()
    expect(form.knownDisplay.value).toBe('none')
    expect(form.knownStatusMessageKey.value).toBe(translationKeys.knownStatusNone)
    expect(form.loadState.value).toBe('ready')
  })

  it('loads known status from the host and maps plain-language keys', async () => {
    const load = vi.fn().mockResolvedValue(knownRow('known'))
    const form = useFeedbackForm({
      fingerprint: 'fp-a',
      loadKnownFingerprint: load
    })

    await vi.waitFor(() => expect(form.loadState.value).toBe('ready'))

    expect(load).toHaveBeenCalledWith('fp-a')
    expect(form.knownEntry.value).toEqual(knownRow('known'))
    expect(form.knownDisplay.value).toBe('known')
    expect(form.knownStatusMessageKey.value).toBe(translationKeys.knownStatusKnown)
  })

  it('treats a missing cache row as new', async () => {
    const load = vi.fn().mockResolvedValue(null)
    const form = useFeedbackForm({
      fingerprint: 'fp-new',
      loadKnownFingerprint: load
    })

    await vi.waitFor(() => expect(form.loadState.value).toBe('ready'))

    expect(form.knownDisplay.value).toBe('new')
    expect(form.knownStatusMessageKey.value).toBe(translationKeys.knownStatusNew)
  })

  it('maps in_progress from the cache', async () => {
    const load = vi.fn().mockResolvedValue(knownRow('in_progress'))
    const form = useFeedbackForm({
      fingerprint: 'fp-a',
      loadKnownFingerprint: load
    })

    await vi.waitFor(() => expect(form.loadState.value).toBe('ready'))

    expect(form.knownDisplay.value).toBe('in_progress')
    expect(form.knownStatusMessageKey.value).toBe(translationKeys.knownStatusInProgress)
  })

  it('surfaces a load error in plain language without throwing', async () => {
    const load = vi.fn().mockRejectedValue(new Error('db locked'))
    const form = useFeedbackForm({
      fingerprint: 'fp-a',
      loadKnownFingerprint: load
    })

    await vi.waitFor(() => expect(form.loadState.value).toBe('ready'))

    expect(form.loadFailed.value).toBe(true)
    expect(form.knownDisplay.value).toBe('error')
    expect(form.knownStatusMessageKey.value).toBe(translationKeys.knownStatusLoadError)
  })

  it('uses knownStatusOverride without calling the loader', async () => {
    const load = vi.fn()
    const form = useFeedbackForm({
      fingerprint: 'fp-a',
      useKnownStatusOverride: true,
      knownStatusOverride: 'in_progress',
      loadKnownFingerprint: load
    })

    await nextTick()
    await Promise.resolve()

    expect(load).not.toHaveBeenCalled()
    expect(form.knownDisplay.value).toBe('in_progress')
  })

  it('reloads when the fingerprint ref changes', async () => {
    const fingerprint = ref<string | null>('fp-1')
    const load = vi
      .fn()
      .mockResolvedValueOnce(knownRow('new', 'fp-1'))
      .mockResolvedValueOnce(knownRow('known', 'fp-2'))

    const form = useFeedbackForm({
      fingerprint,
      loadKnownFingerprint: load
    })

    await vi.waitFor(() => expect(form.knownDisplay.value).toBe('new'))

    fingerprint.value = 'fp-2'
    await vi.waitFor(() => expect(form.knownDisplay.value).toBe('known'))

    expect(load).toHaveBeenCalledTimes(2)
    expect(load).toHaveBeenLastCalledWith('fp-2')
  })

  it('can refreshKnownStatus manually after an error', async () => {
    const load = vi
      .fn()
      .mockRejectedValueOnce(new Error('fail'))
      .mockResolvedValueOnce(knownRow('known'))

    const form = useFeedbackForm({
      fingerprint: 'fp-a',
      loadKnownFingerprint: load
    })

    await vi.waitFor(() => expect(form.knownDisplay.value).toBe('error'))

    await form.refreshKnownStatus()

    expect(form.knownDisplay.value).toBe('known')
    expect(form.loadFailed.value).toBe(false)
  })

  it('surfaces remoteRef from the local cache and refreshes it after sync', async () => {
    const load = vi
      .fn()
      .mockResolvedValueOnce(knownRow('new'))
      .mockResolvedValueOnce({
        ...knownRow('in_progress'),
        remoteRef: '42'
      })

    const form = useFeedbackForm({
      fingerprint: 'fp-a',
      loadKnownFingerprint: load
    })

    await vi.waitFor(() => expect(form.knownDisplay.value).toBe('new'))
    expect(form.knownRemoteRef.value).toBeNull()

    await form.refreshKnownStatus()

    expect(form.knownDisplay.value).toBe('in_progress')
    expect(form.knownRemoteRef.value).toBe('42')
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('hides remoteRef when using a known-status override', async () => {
    const load = vi.fn().mockResolvedValue({
      ...knownRow('known'),
      remoteRef: '99'
    })
    const form = useFeedbackForm({
      fingerprint: 'fp-a',
      useKnownStatusOverride: true,
      knownStatusOverride: 'known',
      loadKnownFingerprint: load
    })

    await nextTick()
    await Promise.resolve()

    expect(load).not.toHaveBeenCalled()
    expect(form.knownRemoteRef.value).toBeNull()
  })

  it('auto-attaches a sanitized extract when logExcerptRaw is provided', async () => {
    const sanitize = vi.fn().mockResolvedValue('{"pin":"[REDACTED]"}')
    const form = useFeedbackForm({
      logExcerptRaw: '{"pin":"4242"}',
      sanitizeLogExtract: sanitize,
      loadKnownFingerprint: vi.fn()
    })

    await vi.waitFor(() => expect(form.attachmentState.value).toBe('attached'))

    expect(sanitize).toHaveBeenCalledWith('{"pin":"4242"}')
    expect(form.attachedExcerpt.value).toBe('{"pin":"[REDACTED]"}')
    expect(form.hasAttachment.value).toBe(true)
  })

  it('attaches a sanitized extract on demand when a raw excerpt exists', async () => {
    const sanitize = vi.fn().mockImplementation(async (raw: string) => `sanitized:${raw}`)
    const form = useFeedbackForm({
      fingerprint: 'fp-a',
      initialNotes: 'desk',
      logExcerptRaw: '{"desk":true}',
      sanitizeLogExtract: sanitize,
      loadKnownFingerprint: vi.fn().mockResolvedValue(null),
      createDraftId: () => 'draft-fixed'
    })

    await vi.waitFor(() => expect(form.loadState.value).toBe('ready'))
    await vi.waitFor(() => expect(form.attachmentState.value).toBe('attached'))

    const excerpt = await form.attachSanitizedLogExtract()

    expect(excerpt).toBe('sanitized:{"desk":true}')
    expect(sanitize).toHaveBeenCalled()
    expect(form.attachmentState.value).toBe('attached')
  })

  it('records a missing-extract error when attach is pressed without raw log data', async () => {
    const sanitize = vi.fn()
    const form = useFeedbackForm({
      sanitizeLogExtract: sanitize,
      loadKnownFingerprint: vi.fn()
    })

    await expect(form.attachSanitizedLogExtract()).resolves.toBeNull()
    expect(sanitize).not.toHaveBeenCalled()
    expect(form.attachmentState.value).toBe('error')
    expect(form.attachmentErrorReason.value).toBe('missing')
    expect(form.hasAttachment.value).toBe(false)
  })

  it('records attachment error when sanitize fails', async () => {
    const form = useFeedbackForm({
      logExcerptRaw: '{"pin":"1"}',
      sanitizeLogExtract: vi.fn().mockRejectedValue(new Error('sanitize failed')),
      loadKnownFingerprint: vi.fn()
    })

    await expect(form.attachSanitizedLogExtract()).resolves.toBeNull()
    expect(form.attachmentState.value).toBe('error')
    expect(form.attachmentErrorReason.value).toBe('sanitize')
    expect(form.hasAttachment.value).toBe(false)
  })

  it('disables prepare until notes and an attached extract are present', async () => {
    const sanitize = vi.fn().mockResolvedValue('{"ok":true}')
    const form = useFeedbackForm({
      logExcerptRaw: '{"ok":false}',
      sanitizeLogExtract: sanitize,
      loadKnownFingerprint: vi.fn()
    })

    expect(form.canPrepareSave.value).toBe(false)
    expect(form.hasNotes.value).toBe(false)

    await vi.waitFor(() => expect(form.hasAttachment.value).toBe(true))
    expect(form.canPrepareSave.value).toBe(false)

    form.setNotes('   ')
    expect(form.canPrepareSave.value).toBe(false)

    form.setNotes('mats')
    expect(form.hasNotes.value).toBe(true)
    expect(form.canPrepareSave.value).toBe(true)
  })

  it('rejects prepare when notes or attachment are still missing', async () => {
    const persist = vi.fn()
    const form = useFeedbackForm({
      saveFeedbackDraft: persist,
      loadKnownFingerprint: vi.fn()
    })

    await expect(form.prepareAndSaveDraft()).resolves.toBeNull()
    expect(persist).not.toHaveBeenCalled()
    expect(form.draftSaveFeedback.value).toBe('idle')
  })

  it('prepares and saves a local ready draft when notes and extract are present', async () => {
    const persist = vi.fn().mockResolvedValue(undefined)
    const sanitize = vi.fn().mockResolvedValue('{"ok":true}')
    const form = useFeedbackForm({
      fingerprint: 'fp-a',
      initialNotes: 'mats',
      logExcerptRaw: '{"ok":false}',
      sanitizeLogExtract: sanitize,
      saveFeedbackDraft: persist,
      loadKnownFingerprint: vi.fn().mockResolvedValue(null),
      createDraftId: () => 'draft-1'
    })

    await vi.waitFor(() => expect(form.canPrepareSave.value).toBe(true))

    await expect(form.prepareAndSaveDraft()).resolves.toBe('draft-1')

    expect(persist).toHaveBeenCalledWith({
      id: 'draft-1',
      kind: 'bug',
      notes: 'mats',
      fingerprint: 'fp-a',
      logExcerptJson: '{"ok":true}',
      status: 'ready'
    })
    expect(form.draftSaveFeedback.value).toBe('success')
    expect(form.lastSavedDraftId.value).toBe('draft-1')
  })

  it('defaults to bug for recovery and allows feature-request validation', async () => {
    const persist = vi.fn().mockResolvedValue(undefined)
    const form = useFeedbackForm({
      openSource: 'recovery',
      fingerprint: 'fp-a',
      saveFeedbackDraft: persist,
      loadKnownFingerprint: vi.fn().mockResolvedValue(null),
      createDraftId: () => 'draft-fr'
    })

    expect(form.kind.value).toBe('bug')
    form.setKind('feature_request')
    expect(form.canPrepareSave.value).toBe(false)

    form.setTitle('Queue on LAN')
    form.setProblem('Staff leave the host')
    form.setDesiredOutcome('Read-only queue')
    form.setUseCase('Weigh-in morning')
    form.setWorkaround('Paper')
    form.setImportance('event_blocking')
    expect(form.canPrepareSave.value).toBe(true)

    await expect(form.prepareAndSaveDraft()).resolves.toBe('draft-fr')
    expect(persist).toHaveBeenCalledWith({
      id: 'draft-fr',
      kind: 'feature_request',
      notes: '',
      fingerprint: null,
      logExcerptJson: null,
      status: 'ready',
      title: 'Queue on LAN',
      problem: 'Staff leave the host',
      desiredOutcome: 'Read-only queue',
      useCase: 'Weigh-in morning',
      workaround: 'Paper',
      importance: 'event_blocking'
    })
  })

  it('clamps feature text fields and remembers status-bar kind choice', () => {
    const form = useFeedbackForm({ openSource: 'status-bar', initialKind: 'bug' })
    const oversized = 'x'.repeat(600)
    form.setTitle(oversized)
    form.setProblem(oversized)
    form.setDesiredOutcome(oversized)
    form.setUseCase(oversized)
    form.setWorkaround(oversized)
    expect(form.title.value).toHaveLength(500)
    expect(form.problem.value).toHaveLength(500)
    expect(form.desiredOutcome.value).toHaveLength(500)
    expect(form.useCase.value).toHaveLength(500)
    expect(form.workaround.value).toHaveLength(500)
    form.setImportance('nice_to_have')
    form.setImportance(null)
    expect(form.importance.value).toBeNull()
    form.setKind('feature_request')
    const again = useFeedbackForm({ openSource: 'status-bar' })
    expect(again.kind.value).toBe('feature_request')
  })

  it('saves feature-request drafts without optional workaround', async () => {
    const persist = vi.fn().mockResolvedValue(undefined)
    const form = useFeedbackForm({
      initialKind: 'feature_request',
      saveFeedbackDraft: persist,
      loadKnownFingerprint: vi.fn(),
      createDraftId: () => 'draft-fr-2'
    })
    form.setTitle('T')
    form.setProblem('P')
    form.setDesiredOutcome('O')
    form.setUseCase('U')
    await expect(form.prepareAndSaveDraft()).resolves.toBe('draft-fr-2')
    expect(persist).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'feature_request',
        workaround: null,
        importance: null
      })
    )
  })

  it('reuses an already attached excerpt when preparing a draft', async () => {
    const sanitize = vi.fn().mockResolvedValue('{"once":true}')
    const persist = vi.fn().mockResolvedValue(undefined)
    const form = useFeedbackForm({
      initialNotes: 'desk',
      logExcerptRaw: '{"once":false}',
      sanitizeLogExtract: sanitize,
      saveFeedbackDraft: persist,
      loadKnownFingerprint: vi.fn(),
      createDraftId: () => 'draft-2'
    })

    await vi.waitFor(() => expect(form.canPrepareSave.value).toBe(true))
    await form.prepareAndSaveDraft()

    expect(sanitize).toHaveBeenCalledTimes(1)
    expect(persist).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'draft-2',
        kind: 'bug',
        notes: 'desk',
        logExcerptJson: '{"once":true}',
        status: 'ready'
      })
    )
  })

  it('sets prepare error when draft persist fails', async () => {
    const form = useFeedbackForm({
      initialNotes: 'mats',
      logExcerptRaw: '{"ok":true}',
      sanitizeLogExtract: vi.fn().mockResolvedValue('{"ok":true}'),
      saveFeedbackDraft: vi.fn().mockRejectedValue(new Error('db')),
      loadKnownFingerprint: vi.fn(),
      createDraftId: () => 'draft-x'
    })

    await vi.waitFor(() => expect(form.canPrepareSave.value).toBe(true))
    await expect(form.prepareAndSaveDraft()).resolves.toBeNull()
    expect(form.draftSaveFeedback.value).toBe('error')
  })
})
