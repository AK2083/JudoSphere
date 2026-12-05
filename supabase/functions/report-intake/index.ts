/// <reference path="./deno.d.ts" />
/**
 * Report intake Edge Function — validate + service-role persist/fold (Feature #136 / Task #151).
 * Anon-key gateway: validates the upload contract, then writes with SUPABASE_SERVICE_ROLE_KEY.
 * Hosts never receive or hold the service role. No organizer Supabase Auth.
 *
 * Uses built-in `Deno.serve` (no deno.land std import — avoids Node/IDE module resolution errors).
 * Ambient types: `./deno.d.ts` (IDE / Deno); this folder is excluded from root ESLint.
 */

import { persistReportIntake } from './persist.ts'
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

  const persisted = await persistReportIntake(result.payload)
  if (!persisted.ok) {
    const status = persisted.error === 'service_role_missing' ? 503 : 500
    return jsonError(status, persisted.error)
  }

  return new Response(
    JSON.stringify({
      ok: true,
      outcome: persisted.outcome,
      event_id: persisted.event_id,
      fingerprint: persisted.fingerprint,
      occurrence_count: persisted.occurrence_count
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  )
})
