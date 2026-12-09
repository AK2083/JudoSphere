/**
 * Pure serialize helpers for the report upload wire contract (Task #174).
 * Omits blank optional fields; never injects secrets or auth tokens.
 */

import type { JsonObject } from './jsonValue'
import type { ReportWirePayload } from './reportWireTypes'

/**
 * Serializes a validated payload to snake_case wire JSON object.
 * Kind-specific optional fields are omitted when unset.
 *
 * @param payload - Validated upload-contract payload
 * @returns Wire object suitable for `JSON.stringify` / Edge POST body
 */
export function serializeReportWirePayload(payload: ReportWirePayload): JsonObject {
  const wire: Record<string, JsonObject[string]> = {
    contract_version: payload.contract_version,
    event_id: payload.event_id,
    app_version: payload.app_version,
    kind: payload.kind
  }

  if (payload.user_notes !== undefined) {
    wire.user_notes = payload.user_notes
  }

  if (payload.kind === 'bug') {
    wire.fingerprint = payload.fingerprint
    wire.occurrence = payload.occurrence
    wire.log_excerpt = payload.log_excerpt
    if (payload.report_kind !== undefined) {
      wire.report_kind = payload.report_kind
    }
    return wire
  }

  wire.title = payload.title
  wire.problem = payload.problem
  wire.desired_outcome = payload.desired_outcome
  wire.use_case = payload.use_case
  if (payload.workaround !== undefined) wire.workaround = payload.workaround
  if (payload.importance !== undefined) wire.importance = payload.importance
  if (payload.fingerprint !== undefined) wire.fingerprint = payload.fingerprint
  if (payload.occurrence !== undefined) wire.occurrence = payload.occurrence
  if (payload.log_excerpt !== undefined) wire.log_excerpt = payload.log_excerpt
  return wire
}

/**
 * Serializes a validated payload to a wire JSON string (no secrets).
 *
 * @param payload - Validated upload-contract payload
 * @returns Compact JSON string for HTTP upload
 */
export function serializeReportWirePayloadJson(payload: ReportWirePayload): string {
  return JSON.stringify(serializeReportWirePayload(payload))
}
