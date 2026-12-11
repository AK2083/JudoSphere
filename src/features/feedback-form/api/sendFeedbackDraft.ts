import {
  prepareReportUploadPayload,
  type ReportUploadSendResult,
  sendReportUploadPayload
} from '@shared/api'

/**
 * Explicitly prepares and sends one local feedback draft to report-intake.
 * Never embeds service-role / GitHub tokens; requires `explicitSend` on the host.
 * @param draftId - Local SQLite draft id (`event_id` on the wire).
 * @returns Host send result (`sent` or `skipped`).
 */
export async function sendFeedbackDraft(draftId: string): Promise<ReportUploadSendResult> {
  const payload = await prepareReportUploadPayload(draftId)
  if (payload == null) {
    throw new Error('feedback_draft_not_preparable')
  }
  return sendReportUploadPayload(payload, { explicitSend: true })
}
