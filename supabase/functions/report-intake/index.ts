/**
 * Minimal local Edge Function stub for report intake (anon key gateway).
 * Writes are validated here; production should use service role only inside the function.
 * Does not require organizer Supabase Auth login.
 *
 * Uses built-in `Deno.serve` (no deno.land std import — avoids Node/IDE module resolution errors).
 * Ambient types: `./deno.d.ts` (IDE / Deno); this folder is excluded from root ESLint.
 */

type ReportWire = {
  contract_version?: number
  event_id?: string
  fingerprint?: string
  occurrence?: number
  sanitized_excerpt?: string
  app_version?: string
  user_notes?: string
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'method_not_allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' }
    })
  }

  let body: ReportWire
  try {
    body = (await req.json()) as ReportWire
  } catch {
    return new Response(JSON.stringify({ error: 'invalid_json' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' }
    })
  }

  if (!body.event_id || !body.fingerprint || body.occurrence == null) {
    return new Response(JSON.stringify({ error: 'missing_idempotency_fields' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' }
    })
  }

  // Idempotent acknowledgement — real fold/persist comes in a later Feature.
  return new Response(
    JSON.stringify({
      ok: true,
      event_id: body.event_id,
      fingerprint: body.fingerprint,
      occurrence: body.occurrence
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  )
})
