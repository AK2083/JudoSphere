import { beforeEach, describe, expect, it, vi } from 'vitest'

const prepareReportUploadPayload = vi.hoisted(() => vi.fn())
const sendReportUploadPayload = vi.hoisted(() => vi.fn())

vi.mock('@shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@shared/api')>()
  return {
    ...actual,
    prepareReportUploadPayload,
    sendReportUploadPayload
  }
})

import { sendFeedbackDraft } from './sendFeedbackDraft'

describe('sendFeedbackDraft', () => {
  beforeEach(() => {
    prepareReportUploadPayload.mockReset()
    sendReportUploadPayload.mockReset()
  })

  it('prepares then sends with explicitSend', async () => {
    const payload = {
      contractVersion: 1,
      eventId: 'draft-1',
      kind: 'feature_request' as const,
      appVersion: '0.0.0',
      userNotes: null,
      title: 'Queue',
      description: 'LAN view'
    }
    prepareReportUploadPayload.mockResolvedValue(payload)
    sendReportUploadPayload.mockResolvedValue({
      status: 'sent',
      httpStatus: 200,
      fingerprint: '',
      cacheStatus: 'new',
      remoteRef: '42'
    })

    await expect(sendFeedbackDraft('draft-1')).resolves.toEqual({
      status: 'sent',
      httpStatus: 200,
      fingerprint: '',
      cacheStatus: 'new',
      remoteRef: '42'
    })
    expect(prepareReportUploadPayload).toHaveBeenCalledWith('draft-1')
    expect(sendReportUploadPayload).toHaveBeenCalledWith(payload, { explicitSend: true })
  })

  it('throws when the draft cannot be prepared', async () => {
    prepareReportUploadPayload.mockResolvedValue(null)
    await expect(sendFeedbackDraft('missing')).rejects.toThrow('feedback_draft_not_preparable')
    expect(sendReportUploadPayload).not.toHaveBeenCalled()
  })
})
