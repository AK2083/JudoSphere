import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  bumpFingerprintOccurrence,
  deriveErrorFingerprint,
  getErrorEvent,
  getFeedbackDraft,
  getFingerprintGate,
  getKnownFingerprint,
  insertErrorEvent,
  listErrorEventsByFingerprint,
  listFeedbackDraftsByStatus,
  prepareReportUploadPayload,
  prepareReportUploadPayloads,
  preprocessErrorReportEvent,
  refreshKnownFingerprintStatus,
  sendReportUploadPayload,
  serializeReportUploadPayload,
  upsertFeedbackDraft,
  upsertFingerprintGate,
  upsertKnownFingerprint
} from './errorReport'

const invokeMock = vi.hoisted(() => vi.fn())

vi.mock('@tauri-apps/api/core', () => ({
  invoke: invokeMock
}))

describe('errorReport facade', () => {
  beforeEach(() => {
    invokeMock.mockReset()
    invokeMock.mockResolvedValue(undefined)
  })

  it('inserts and reads error events', async () => {
    const event = {
      id: 'evt-1',
      fingerprint: 'fp-a',
      source: 'ui',
      message: 'boom',
      contextJson: null,
      occurredAt: null
    }
    await insertErrorEvent(event)
    expect(invokeMock).toHaveBeenCalledWith('insert_error_event', { event })

    invokeMock.mockResolvedValueOnce({ ...event, occurredAt: 't', createdAt: 't' })
    await expect(getErrorEvent('evt-1')).resolves.toMatchObject({ id: 'evt-1' })
    expect(invokeMock).toHaveBeenCalledWith('get_error_event', { id: 'evt-1' })

    invokeMock.mockResolvedValueOnce([])
    await expect(listErrorEventsByFingerprint('fp-a')).resolves.toEqual([])
    expect(invokeMock).toHaveBeenCalledWith('list_error_events_by_fingerprint', {
      fingerprint: 'fp-a'
    })
  })

  it('writes and bumps fingerprint gates', async () => {
    const gate = {
      fingerprint: 'fp-a',
      occurrenceCount: 1,
      firstSeenAt: null,
      lastSeenAt: null,
      cooldownUntil: null
    }
    await upsertFingerprintGate(gate)
    expect(invokeMock).toHaveBeenCalledWith('upsert_fingerprint_gate', { gate })

    invokeMock.mockResolvedValueOnce({
      fingerprint: 'fp-a',
      occurrenceCount: 2,
      firstSeenAt: 'a',
      lastSeenAt: 'b',
      cooldownUntil: 'c',
      updatedAt: 'd'
    })
    await expect(bumpFingerprintOccurrence('fp-a', 'c')).resolves.toMatchObject({
      occurrenceCount: 2
    })
    expect(invokeMock).toHaveBeenCalledWith('bump_fingerprint_occurrence', {
      fingerprint: 'fp-a',
      cooldownUntil: 'c'
    })

    invokeMock.mockResolvedValueOnce(null)
    await expect(getFingerprintGate('fp-a')).resolves.toBeNull()
    expect(invokeMock).toHaveBeenCalledWith('get_fingerprint_gate', { fingerprint: 'fp-a' })
  })

  it('upserts known fingerprints and feedback drafts', async () => {
    const entry = {
      fingerprint: 'fp-a',
      status: 'known' as const,
      remoteRef: 'GH-1',
      notes: null
    }
    await upsertKnownFingerprint(entry)
    expect(invokeMock).toHaveBeenCalledWith('upsert_known_fingerprint', { entry })

    invokeMock.mockResolvedValueOnce({
      ...entry,
      notes: null,
      createdAt: 't',
      updatedAt: 't'
    })
    await expect(getKnownFingerprint('fp-a')).resolves.toMatchObject({ status: 'known' })

    const draft = {
      id: 'draft-1',
      fingerprint: 'fp-a',
      notes: 'hall',
      logExcerptJson: null,
      status: 'pending' as const
    }
    await upsertFeedbackDraft(draft)
    expect(invokeMock).toHaveBeenCalledWith('upsert_feedback_draft', { draft })

    invokeMock.mockResolvedValueOnce({
      ...draft,
      fingerprint: 'fp-a',
      logExcerptJson: null,
      createdAt: 't',
      updatedAt: 't'
    })
    await expect(getFeedbackDraft('draft-1')).resolves.toMatchObject({ id: 'draft-1' })

    invokeMock.mockResolvedValueOnce([])
    await expect(listFeedbackDraftsByStatus('pending')).resolves.toEqual([])
    expect(invokeMock).toHaveBeenCalledWith('list_feedback_drafts_by_status', {
      status: 'pending'
    })
  })

  it('passes null cooldown when bump omits the argument', async () => {
    invokeMock.mockResolvedValueOnce({
      fingerprint: 'fp-a',
      occurrenceCount: 1,
      firstSeenAt: 'a',
      lastSeenAt: 'b',
      cooldownUntil: null,
      updatedAt: 'd'
    })
    await bumpFingerprintOccurrence('fp-a')
    expect(invokeMock).toHaveBeenCalledWith('bump_fingerprint_occurrence', {
      fingerprint: 'fp-a',
      cooldownUntil: null
    })
  })

  it('derives fingerprints via the host command', async () => {
    invokeMock.mockResolvedValueOnce('abc123')
    const input = {
      message: 'boom',
      errorType: 'TypeError',
      frames: ['at score (App.vue:10)']
    }
    await expect(deriveErrorFingerprint(input)).resolves.toBe('abc123')
    expect(invokeMock).toHaveBeenCalledWith('derive_error_fingerprint', { input })
  })

  it('prepares report upload payloads from local drafts without uploading', async () => {
    const payload = {
      contractVersion: 1,
      eventId: 'draft-1',
      fingerprint: 'fp-a',
      occurrence: 2,
      logExcerpt: '{}',
      appVersion: '0.0.0',
      userNotes: 'hall'
    }
    invokeMock.mockResolvedValueOnce(payload)
    await expect(prepareReportUploadPayload('draft-1')).resolves.toEqual(payload)
    expect(invokeMock).toHaveBeenCalledWith('prepare_report_upload_payload', {
      draftId: 'draft-1'
    })

    invokeMock.mockResolvedValueOnce(null)
    await expect(prepareReportUploadPayload('missing')).resolves.toBeNull()

    invokeMock.mockResolvedValueOnce([payload])
    await expect(prepareReportUploadPayloads()).resolves.toEqual([payload])
    expect(invokeMock).toHaveBeenCalledWith('prepare_report_upload_payloads')

    invokeMock.mockResolvedValueOnce('{"event_id":"draft-1"}')
    await expect(serializeReportUploadPayload(payload)).resolves.toBe('{"event_id":"draft-1"}')
    expect(invokeMock).toHaveBeenCalledWith('serialize_report_upload_payload', { payload })
  })

  it('sends prepared payloads only via explicit host command options', async () => {
    const payload = {
      contractVersion: 1,
      eventId: 'draft-1',
      fingerprint: 'fp-a',
      occurrence: 1,
      logExcerpt: '{}',
      appVersion: '0.0.0',
      userNotes: null
    }
    invokeMock.mockResolvedValueOnce({
      status: 'sent',
      httpStatus: 200,
      fingerprint: 'fp-a',
      cacheStatus: 'known',
      remoteRef: '42'
    })
    await expect(
      sendReportUploadPayload(payload, {
        explicitSend: true,
        supabaseUrl: 'http://127.0.0.1:54321',
        anonKey: 'anon-test'
      })
    ).resolves.toEqual({
      status: 'sent',
      httpStatus: 200,
      fingerprint: 'fp-a',
      cacheStatus: 'known',
      remoteRef: '42'
    })
    expect(invokeMock).toHaveBeenCalledWith('send_report_upload_payload_cmd', {
      payload,
      options: {
        explicitSend: true,
        forceOffline: null,
        supabaseUrl: 'http://127.0.0.1:54321',
        anonKey: 'anon-test'
      }
    })

    invokeMock.mockResolvedValueOnce({ status: 'skipped', reason: 'offline' })
    await expect(
      sendReportUploadPayload(payload, { explicitSend: true, forceOffline: true })
    ).resolves.toEqual({ status: 'skipped', reason: 'offline' })
  })

  it('refreshes known-fingerprint status only via explicit host options', async () => {
    const bodyJson =
      '{"ok":true,"outcome":"inserted","event_id":"draft-1","fingerprint":"fp-a","occurrence_count":1,"status":"known","remote_ref":"42"}'
    invokeMock.mockResolvedValueOnce({
      status: 'applied',
      fingerprint: 'fp-a',
      cacheStatus: 'known',
      remoteRef: '42'
    })
    await expect(
      refreshKnownFingerprintStatus(bodyJson, {
        explicitRefresh: true,
        supabaseUrl: 'http://127.0.0.1:54321',
        anonKey: 'anon-test'
      })
    ).resolves.toEqual({
      status: 'applied',
      fingerprint: 'fp-a',
      cacheStatus: 'known',
      remoteRef: '42'
    })
    expect(invokeMock).toHaveBeenCalledWith('refresh_known_fingerprint_status_cmd', {
      bodyJson,
      options: {
        explicitRefresh: true,
        forceOffline: null,
        supabaseUrl: 'http://127.0.0.1:54321',
        anonKey: 'anon-test'
      }
    })

    invokeMock.mockResolvedValueOnce({ status: 'skipped', reason: 'offline' })
    await expect(
      refreshKnownFingerprintStatus(bodyJson, { explicitRefresh: true, forceOffline: true })
    ).resolves.toEqual({ status: 'skipped', reason: 'offline' })
  })

  it('preprocesses error reports via the host gate command', async () => {
    const event = {
      id: 'evt-1',
      fingerprint: 'fp-a',
      source: 'ui',
      message: 'boom',
      contextJson: null,
      occurredAt: null
    }
    const result = {
      disposition: 'gated' as const,
      fingerprint: 'fp-a',
      gate: {
        fingerprint: 'fp-a',
        occurrenceCount: 2,
        firstSeenAt: 'a',
        lastSeenAt: 'b',
        cooldownUntil: 'c',
        updatedAt: 'd'
      },
      known: {
        fingerprint: 'fp-a',
        status: 'new' as const,
        remoteRef: null,
        notes: null,
        createdAt: 't',
        updatedAt: 't'
      },
      event: null
    }
    invokeMock.mockResolvedValueOnce(result)
    await expect(preprocessErrorReportEvent(event, { cooldownSeconds: 60 })).resolves.toEqual(
      result
    )
    expect(invokeMock).toHaveBeenCalledWith('preprocess_error_report_event', {
      event,
      options: { cooldownSeconds: 60 }
    })

    invokeMock.mockResolvedValueOnce(result)
    await preprocessErrorReportEvent(event)
    expect(invokeMock).toHaveBeenCalledWith('preprocess_error_report_event', {
      event,
      options: null
    })
  })
})
