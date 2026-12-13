/// <reference path="./deno.d.ts" />
/**
 * Report intake Edge Function — validate, rate-gate, service-role persist.
 * Anon-key gateway: validates the upload contract, applies a per-fingerprint rate gate for bugs,
 * then writes with SUPABASE_SERVICE_ROLE_KEY. Feature requests skip fingerprint fold/rate-gate
 * and open GitHub Feature issues (Task #178). Hosts never receive or hold the service role.
 * Success body carries host known-fingerprint cache fields. No organizer Supabase Auth.
 *
 * Uses built-in `Deno.serve` (no deno.land std import — avoids Node/IDE module resolution errors).
 * Ambient types: `./deno.d.ts` (IDE / Deno); this folder is excluded from root ESLint.
 */

import { buildHostCacheStatus } from './hostCache.ts'
import { persistReportIntake } from './persist.ts'
import { persistFeatureRequestIntake } from './persistFeatureRequest.ts'
import { applyFingerprintRateGate } from './rateGate.ts'
import type { JsonValue } from './types.ts'
import { isReportWireBugPayload } from './types.ts'
import { jsonError, validateReportWireBody, validateReportWireMethod } from './validate.ts'

function logIntakeFailure(error: string, status: number, field?: string): void {
  console.error(
    JSON.stringify({
      scope: 'report-intake',
      level: 'error',
      error,
      status,
      field: field ?? null,
      at: new Date().toISOString()
    })
  )
}

function failResponse(status: number, error: string, field?: string): Response {
  logIntakeFailure(error, status, field)
  return jsonError(status, error, field)
}

Deno.serve(async (req) => {
  const methodFailure = validateReportWireMethod(req.method)
  if (methodFailure) {
    return failResponse(405, methodFailure.error)
  }

  let body: JsonValue
  try {
    body = (await req.json()) as JsonValue
  } catch {
    return failResponse(400, 'invalid_json')
  }

  const result = validateReportWireBody(body)
  if (!result.ok) {
    return failResponse(400, result.error, result.field)
  }

  if (!isReportWireBugPayload(result.payload)) {
    const persisted = await persistFeatureRequestIntake(result.payload)
    if (!persisted.ok) {
      const status = persisted.error === 'service_role_missing' ? 503 : 500
      return failResponse(status, persisted.error)
    }
    return new Response(JSON.stringify(buildHostCacheStatus(persisted)), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    })
  }

  const payload = result.payload
  const rate = await applyFingerprintRateGate(payload.fingerprint)
  if (!rate.allow) {
    const response = failResponse(429, rate.error)
    response.headers.set('Retry-After', String(rate.retry_after_seconds))
    return response
  }

  const persisted = await persistReportIntake(payload)
  if (!persisted.ok) {
    const status = persisted.error === 'service_role_missing' ? 503 : 500
    return failResponse(status, persisted.error)
  }

  return new Response(JSON.stringify(buildHostCacheStatus(persisted)), {
    status: 200,
    headers: { 'Content-Type': 'application/json' }
  })
})
