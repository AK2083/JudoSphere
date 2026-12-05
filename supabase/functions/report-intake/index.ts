/// <reference path="./deno.d.ts" />
/**
 * Report intake Edge Function — validate path (Feature #136 / Task #150).
 * Anon-key gateway: validates the upload contract, does not write tables yet.
 * Persist/fold with service role lands in a later Task. No organizer Supabase Auth.
 *
 * Uses built-in `Deno.serve` (no deno.land std import — avoids Node/IDE module resolution errors).
 * Ambient types: `./deno.d.ts` (IDE / Deno); this folder is excluded from root ESLint.
 */

import type { JsonValue } from './types.ts'
import { jsonError, validateReportWireBody, validateReportWireMethod } from './validate.ts'

Deno.serve(async (req) => {
  const methodFailure = validateReportWireMethod(req.method)
  if (methodFailure) {
    return jsonError(405, methodFailure.error)
  }

  let body: JsonValue
  try {
    body = (await req.json()) as JsonValue
  } catch {
    return jsonError(400, 'invalid_json')
  }

  const result = validateReportWireBody(body)
  if (!result.ok) {
    return jsonError(400, result.error, result.field)
  }

  // Validated acknowledgement only — no database writes in this Task.
  const { payload } = result
  return new Response(
    JSON.stringify({
      ok: true,
      contract_version: payload.contract_version,
      event_id: payload.event_id,
      fingerprint: payload.fingerprint,
      occurrence: payload.occurrence,
      app_version: payload.app_version,
      ...(payload.user_notes !== undefined ? { user_notes: payload.user_notes } : {})
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  )
})
