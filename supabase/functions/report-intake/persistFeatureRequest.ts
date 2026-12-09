/// <reference path="./supabase-js.d.ts" />
/**
 * Service-role persist for feature-request intake (Feature #143 / Task #178).
 * Idempotent on `event_id`. Does **not** upsert `report_fingerprint_aggregates`.
 * Opens/updates GitHub Feature issues via server `GITHUB_TOKEN` only.
 */

import { createClient } from 'jsr:@supabase/supabase-js@2'

import {
  decideGitHubFeatureIssueMapping,
  eventFieldsAfterGitHubFeatureIssueCreate
} from './attachGitHubFeatureIssue.ts'
import { createFeatureGitHubIssue } from './createFeatureIssue.ts'
import { readGitHubGateConfigFromEnv } from './githubClient.ts'
import { applyGitHubIssueCreateRateGate } from './issueCreateRateGate.ts'
import { updateFingerprintGitHubIssue } from './updateIssue.ts'
import type {
  ReportFeatureRequestEventInsert,
  ReportIntakePersistOutcome,
  ReportIntakePersistResult,
  ReportIntakePersistSuccess,
  ReportWireFeatureRequestPayload
} from './types.ts'

const EVENTS_TABLE = 'report_intake_events'

type EventExistingRow = {
  event_id: string
  remote_ref: string | null
}

type ServiceRoleClient = ReturnType<typeof createClient>

function readServiceRoleEnv(): { url: string; serviceRoleKey: string } | null {
  const url = Deno.env.get('SUPABASE_URL')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !serviceRoleKey) {
    return null
  }
  return { url, serviceRoleKey }
}

function featureRequestSyntheticFingerprint(eventId: string): string {
  const hex = eventId.replace(/-/g, '').toLowerCase()
  return (`fe${hex}${'0'.repeat(64)}`).slice(0, 64)
}

function buildFeatureRequestEventInsert(
  payload: ReportWireFeatureRequestPayload
): ReportFeatureRequestEventInsert {
  return {
    event_id: payload.event_id,
    intake_kind: 'feature_request',
    fingerprint: featureRequestSyntheticFingerprint(payload.event_id),
    occurrence: 1,
    contract_version: payload.contract_version,
    log_excerpt: '{}',
    app_version: payload.app_version,
    user_notes: payload.user_notes ?? null,
    title: payload.title,
    problem: payload.problem,
    desired_outcome: payload.desired_outcome,
    use_case: payload.use_case,
    workaround: payload.workaround ?? null,
    importance: payload.importance ?? null,
    remote_ref: null
  }
}

function hostCacheSuccess(
  outcome: ReportIntakePersistOutcome,
  payload: ReportWireFeatureRequestPayload,
  remote_ref: string | null
): ReportIntakePersistSuccess {
  return {
    ok: true,
    outcome,
    event_id: payload.event_id,
    fingerprint: featureRequestSyntheticFingerprint(payload.event_id),
    occurrence_count: 1,
    status: remote_ref ? 'known' : 'new',
    remote_ref
  }
}

async function syncGitHubFeatureIssueMapping(
  supabase: ServiceRoleClient,
  payload: ReportWireFeatureRequestPayload,
  remote_ref: string | null
): Promise<string | null> {
  const decision = decideGitHubFeatureIssueMapping(remote_ref, payload)
  const config = readGitHubGateConfigFromEnv()
  if (!config.ok) {
    if (decision.action === 'update') {
      return decision.remote_ref
    }
    return remote_ref
  }

  if (decision.action === 'update') {
    const updated = await updateFingerprintGitHubIssue(
      config.config,
      decision.issueNumber,
      decision.commentBody
    )
    if (!updated.ok) {
      console.error(
        JSON.stringify({
          scope: 'report-intake',
          level: 'error',
          error: updated.error,
          status: updated.status ?? null,
          at: new Date().toISOString()
        })
      )
    }
    return decision.remote_ref
  }

  const createGate = applyGitHubIssueCreateRateGate()
  if (!createGate.allow) {
    console.error(
      JSON.stringify({
        scope: 'report-intake',
        level: 'error',
        error: createGate.error,
        retry_after_seconds: createGate.retry_after_seconds,
        at: new Date().toISOString()
      })
    )
    return remote_ref
  }

  const created = await createFeatureGitHubIssue(config.config, decision.draft)
  if (!created.ok) {
    console.error(
      JSON.stringify({
        scope: 'report-intake',
        level: 'error',
        error: created.error,
        status: created.status ?? null,
        at: new Date().toISOString()
      })
    )
    return remote_ref
  }

  const mapped = eventFieldsAfterGitHubFeatureIssueCreate(created.issueNumber)
  if (!mapped) {
    return remote_ref
  }

  const { error: updateError } = await supabase
    .from<EventExistingRow>(EVENTS_TABLE)
    .update({ remote_ref: mapped.remote_ref })
    .eq('event_id', payload.event_id)

  if (updateError) {
    console.error(
      JSON.stringify({
        scope: 'report-intake',
        level: 'error',
        error: 'remote_ref_persist_failed',
        at: new Date().toISOString()
      })
    )
    return remote_ref
  }

  return mapped.remote_ref
}

async function hostCacheWithOptionalGitHub(
  supabase: ServiceRoleClient,
  outcome: ReportIntakePersistOutcome,
  payload: ReportWireFeatureRequestPayload,
  remote_ref: string | null
): Promise<ReportIntakePersistSuccess> {
  const mappedRef = await syncGitHubFeatureIssueMapping(supabase, payload, remote_ref)
  return hostCacheSuccess(outcome, payload, mappedRef)
}

/**
 * Inserts a feature-request receipt with the service role (no fingerprint catalog fold).
 * Idempotent on `event_id`. Unmapped receipts may open a Feature GitHub issue.
 */
export async function persistFeatureRequestIntake(
  payload: ReportWireFeatureRequestPayload
): Promise<ReportIntakePersistResult> {
  const env = readServiceRoleEnv()
  if (!env) {
    return { ok: false, error: 'service_role_missing' }
  }

  const supabase = createClient(env.url, env.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  })

  const { data: existingEvent, error: existingEventError } = await supabase
    .from<EventExistingRow>(EVENTS_TABLE)
    .select('event_id, remote_ref')
    .eq('event_id', payload.event_id)
    .maybeSingle()

  if (existingEventError) {
    return { ok: false, error: 'persist_failed' }
  }

  if (existingEvent) {
    return hostCacheWithOptionalGitHub(
      supabase,
      'idempotent_replay',
      payload,
      existingEvent.remote_ref ?? null
    )
  }

  const eventRow = buildFeatureRequestEventInsert(payload)
  const { error: insertError } = await supabase
    .from<ReportFeatureRequestEventInsert>(EVENTS_TABLE)
    .insert(eventRow)

  if (insertError) {
    if (insertError.code === '23505') {
      const { data: raced, error: racedError } = await supabase
        .from<EventExistingRow>(EVENTS_TABLE)
        .select('event_id, remote_ref')
        .eq('event_id', payload.event_id)
        .maybeSingle()
      if (racedError || !raced) {
        return { ok: false, error: 'persist_failed' }
      }
      return hostCacheWithOptionalGitHub(
        supabase,
        'idempotent_replay',
        payload,
        raced.remote_ref ?? null
      )
    }
    return { ok: false, error: 'persist_failed' }
  }

  return hostCacheWithOptionalGitHub(supabase, 'inserted', payload, null)
}
