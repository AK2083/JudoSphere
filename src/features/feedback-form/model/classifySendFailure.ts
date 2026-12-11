/**
 * Maps host/send failures to form feedback states with actionable user copy.
 */

/** Visible outcome after an explicit send attempt. */
export type DraftSendFeedback =
  | 'idle'
  | 'sending'
  | 'sent'
  | 'skipped_offline'
  | 'skipped_not_allowed'
  | 'error_network'
  | 'error_config'
  | 'error_prepare'
  | 'error'

function messageOf(error: unknown): string {
  if (error instanceof Error) {
    return error.message
  }
  if (typeof error === 'string') {
    return error
  }
  return ''
}

/**
 * Classifies a thrown send failure into a form feedback state.
 * Never surfaces raw host/env strings in the UI — only the state key.
 *
 * @param error - Thrown value from prepare/persist/send
 * @returns Feedback state for i18n message selection
 */
export function classifySendFailure(error: unknown): DraftSendFeedback {
  const lower = messageOf(error).toLowerCase()

  if (lower.includes('feedback_draft_not_preparable')) {
    return 'error_prepare'
  }

  if (
    lower.includes('is not set') ||
    lower.includes('both be provided') ||
    lower.includes('both omitted') ||
    lower.includes('anon key only')
  ) {
    return 'error_config'
  }

  if (
    lower.includes('http 401') ||
    lower.includes('http 403') ||
    lower.includes('http 404') ||
    lower.includes('http 5') ||
    lower.includes('transport') ||
    lower.includes('connection') ||
    lower.includes('timed out') ||
    lower.includes('timeout') ||
    lower.includes('network') ||
    lower.includes('dns') ||
    lower.includes('failed to') ||
    lower.includes('error sending') ||
    lower.includes('report intake http')
  ) {
    return 'error_network'
  }

  return 'error'
}
