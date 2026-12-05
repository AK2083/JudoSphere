/// <reference path="./supabase-js.d.ts" />
/**
 * Service-role persist/fold for report-intake (Feature #136 / Task #151–#152).
 * Uses SUPABASE_SERVICE_ROLE_KEY from the Edge runtime only — never returned to the host.
 */

import { createClient } from 'jsr:@supabase/supabase-js@2'

import { buildFingerprintAggregateUpsert, buildReportIntakeEventInsert } from './fold.ts'
import type {
  ReportFingerprintAggregateExisting,
  ReportFingerprintStatus,
  ReportIntakeEventInsert,
  ReportIntakePersistOutcome,
  ReportIntakePersistResult,
  ReportIntakePersistSuccess,
  ReportWirePayload
} from './types.ts'

const EVENTS_TABLE = 'report_intake_events'
const AGGREGATES_TABLE = 'report_fingerprint_aggregates'

type EventIdRow = { event_id: string }
type AggregateExistingRow = {
  occurrence_count: number
  status: string
  remote_ref: string | null
}
type AggregateInsertRow = {
  fingerprint: string
  occurrence_count: number
  status: string
  remote_ref: string | null
  first_seen: string
  updated_at: string
}
type AggregateUpdateRow = {
  occurrence_count: number
  updated_at: string
}

function readServiceRoleEnv(): { url: string; serviceRoleKey: string } | null {
  const url = Deno.env.get('SUPABASE_URL')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !serviceRoleKey) {
    return null
  }
  return { url, serviceRoleKey }
}

function isFingerprintStatus(value: string): value is ReportFingerprintStatus {
  return value === 'new' || value === 'known' || value === 'in_progress'
}

function hostCacheSuccess(
  outcome: ReportIntakePersistOutcome,
  payload: ReportWirePayload,
  occurrence_count: number,
  status: ReportFingerprintStatus,
  remote_ref: string | null
): ReportIntakePersistSuccess {
  return {
    ok: true,
    outcome,
    event_id: payload.event_id,
    fingerprint: payload.fingerprint,
    occurrence_count,
    status,
    remote_ref
  }
}

/**
 * Inserts a receipt and folds the fingerprint catalog with the service role.
 * Idempotent on `event_id`: retries do not insert a second receipt or re-fold counts.
 *
 * @param payload - Validated upload-contract payload
 * @returns Persist result with host-cache status fields (no secrets)
 */
export async function persistReportIntake(
  payload: ReportWirePayload
): Promise<ReportIntakePersistResult> {
  const env = readServiceRoleEnv()
  if (!env) {
    return { ok: false, error: 'service_role_missing' }
  }

  const supabase = createClient(env.url, env.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  })

  const { data: existingEvent, error: existingEventError } = await supabase
    .from<EventIdRow>(EVENTS_TABLE)
    .select('event_id')
    .eq('event_id', payload.event_id)
    .maybeSingle()

  if (existingEventError) {
    return { ok: false, error: 'persist_failed' }
  }

  if (existingEvent) {
    const { data: aggregate, error: aggregateError } = await supabase
      .from<AggregateExistingRow>(AGGREGATES_TABLE)
      .select('occurrence_count, status, remote_ref')
      .eq('fingerprint', payload.fingerprint)
      .maybeSingle()

    if (aggregateError) {
      return { ok: false, error: 'persist_failed' }
    }

    const status = aggregate && isFingerprintStatus(aggregate.status) ? aggregate.status : 'new'
    return hostCacheSuccess(
      'idempotent_replay',
      payload,
      aggregate?.occurrence_count ?? payload.occurrence,
      status,
      aggregate?.remote_ref ?? null
    )
  }

  const eventRow: ReportIntakeEventInsert = buildReportIntakeEventInsert(payload)
  const { error: insertError } = await supabase
    .from<ReportIntakeEventInsert>(EVENTS_TABLE)
    .insert(eventRow)
  if (insertError) {
    if (insertError.code === '23505') {
      const { data: aggregate, error: aggregateError } = await supabase
        .from<AggregateExistingRow>(AGGREGATES_TABLE)
        .select('occurrence_count, status, remote_ref')
        .eq('fingerprint', payload.fingerprint)
        .maybeSingle()
      if (aggregateError) {
        return { ok: false, error: 'persist_failed' }
      }
      const status = aggregate && isFingerprintStatus(aggregate.status) ? aggregate.status : 'new'
      return hostCacheSuccess(
        'idempotent_replay',
        payload,
        aggregate?.occurrence_count ?? payload.occurrence,
        status,
        aggregate?.remote_ref ?? null
      )
    }
    return { ok: false, error: 'persist_failed' }
  }

  const { data: existingAggregate, error: existingAggregateError } = await supabase
    .from<AggregateExistingRow>(AGGREGATES_TABLE)
    .select('occurrence_count, status, remote_ref')
    .eq('fingerprint', payload.fingerprint)
    .maybeSingle()

  if (existingAggregateError) {
    return { ok: false, error: 'persist_failed' }
  }

  let existing: ReportFingerprintAggregateExisting | null = null
  if (existingAggregate && isFingerprintStatus(existingAggregate.status)) {
    existing = {
      occurrence_count: existingAggregate.occurrence_count,
      status: existingAggregate.status,
      remote_ref: existingAggregate.remote_ref
    }
  }

  const aggregateUpsert = buildFingerprintAggregateUpsert(payload, existing)
  const nowIso = new Date().toISOString()

  if (existing) {
    const { error: updateError } = await supabase
      .from<AggregateUpdateRow>(AGGREGATES_TABLE)
      .update({
        occurrence_count: aggregateUpsert.occurrence_count,
        updated_at: nowIso
      })
      .eq('fingerprint', payload.fingerprint)

    if (updateError) {
      return { ok: false, error: 'persist_failed' }
    }
  } else {
    const aggregateInsert: AggregateInsertRow = {
      fingerprint: aggregateUpsert.fingerprint,
      occurrence_count: aggregateUpsert.occurrence_count,
      status: aggregateUpsert.status,
      remote_ref: aggregateUpsert.remote_ref,
      first_seen: nowIso,
      updated_at: nowIso
    }
    const { error: insertAggregateError } = await supabase
      .from<AggregateInsertRow>(AGGREGATES_TABLE)
      .insert(aggregateInsert)

    if (insertAggregateError) {
      if (insertAggregateError.code !== '23505') {
        return { ok: false, error: 'persist_failed' }
      }
      const { data: racedAggregate, error: racedReadError } = await supabase
        .from<AggregateExistingRow>(AGGREGATES_TABLE)
        .select('occurrence_count, status, remote_ref')
        .eq('fingerprint', payload.fingerprint)
        .maybeSingle()
      if (racedReadError || !racedAggregate || !isFingerprintStatus(racedAggregate.status)) {
        return { ok: false, error: 'persist_failed' }
      }
      const racedUpsert = buildFingerprintAggregateUpsert(payload, {
        occurrence_count: racedAggregate.occurrence_count,
        status: racedAggregate.status,
        remote_ref: racedAggregate.remote_ref
      })
      const { error: raceUpdateError } = await supabase
        .from<AggregateUpdateRow>(AGGREGATES_TABLE)
        .update({
          occurrence_count: racedUpsert.occurrence_count,
          updated_at: nowIso
        })
        .eq('fingerprint', payload.fingerprint)
      if (raceUpdateError) {
        return { ok: false, error: 'persist_failed' }
      }
      return hostCacheSuccess(
        'inserted',
        payload,
        racedUpsert.occurrence_count,
        racedUpsert.status,
        racedUpsert.remote_ref
      )
    }
  }

  return hostCacheSuccess(
    'inserted',
    payload,
    aggregateUpsert.occurrence_count,
    aggregateUpsert.status,
    aggregateUpsert.remote_ref
  )
}
