import { beforeEach, describe, expect, it, vi } from 'vitest'

const upsertFeedbackDraft = vi.hoisted(() => vi.fn())

vi.mock('@shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@shared/api')>()
  return {
    ...actual,
    upsertFeedbackDraft
  }
})

import { saveFeedbackDraft } from './saveFeedbackDraft'

describe('saveFeedbackDraft', () => {
  beforeEach(() => {
    upsertFeedbackDraft.mockReset()
    upsertFeedbackDraft.mockResolvedValue(undefined)
  })

  it('persists a ready local bug draft with sanitized excerpt', async () => {
    await saveFeedbackDraft({
      id: 'draft-1',
      notes: 'mat desk',
      fingerprint: 'fp-a',
      logExcerptJson: '{"kind":"x"}'
    })

    expect(upsertFeedbackDraft).toHaveBeenCalledWith({
      id: 'draft-1',
      kind: 'bug',
      notes: 'mat desk',
      fingerprint: 'fp-a',
      logExcerptJson: '{"kind":"x"}',
      status: 'ready',
      title: null,
      problem: null,
      desiredOutcome: null,
      useCase: null,
      workaround: null,
      importance: null
    })
  })

  it('defaults missing optional fields for a local-only bug draft', async () => {
    await saveFeedbackDraft({
      id: 'draft-2',
      notes: 'notes only',
      status: 'pending'
    })

    expect(upsertFeedbackDraft).toHaveBeenCalledWith({
      id: 'draft-2',
      kind: 'bug',
      notes: 'notes only',
      fingerprint: null,
      logExcerptJson: null,
      status: 'pending',
      title: null,
      problem: null,
      desiredOutcome: null,
      useCase: null,
      workaround: null,
      importance: null
    })
  })

  it('persists feature-request fields without uploading', async () => {
    await saveFeedbackDraft({
      id: 'draft-fr',
      kind: 'feature_request',
      notes: 'desk',
      status: 'pending',
      title: 'Queue on LAN',
      problem: 'Staff leave the host',
      desiredOutcome: 'Read-only queue',
      useCase: 'Weigh-in morning',
      workaround: 'Paper',
      importance: 'event_blocking'
    })

    expect(upsertFeedbackDraft).toHaveBeenCalledWith({
      id: 'draft-fr',
      kind: 'feature_request',
      notes: 'desk',
      fingerprint: null,
      logExcerptJson: null,
      status: 'pending',
      title: 'Queue on LAN',
      problem: 'Staff leave the host',
      desiredOutcome: 'Read-only queue',
      useCase: 'Weigh-in morning',
      workaround: 'Paper',
      importance: 'event_blocking'
    })
  })
})
