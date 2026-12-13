/// <reference path="./supabase-js.d.ts" />
/**
 * Persistent sliding-window timestamps for report-intake rate gates (service role only).
 */

import { createClient } from 'jsr:@supabase/supabase-js@2'

export const REPORT_INTAKE_RATE_LIMIT_TABLE = 'report_intake_rate_limit_buckets'
export const GITHUB_ISSUE_CREATE_RATE_BUCKET_KEY = '__github_issue_create__'

type RateLimitRow = {
  bucket_key: string
  hit_timestamps_ms: number[]
}

type RateLimitUpsertRow = RateLimitRow & {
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

function createServiceRoleClient() {
  const env = readServiceRoleEnv()
  if (!env) {
    return null
  }
  return createClient(env.url, env.serviceRoleKey)
}

/**
 * Loads prior hit timestamps for a rate-limit bucket.
 *
 * @param bucketKey - Fingerprint hex or global GitHub-create key
 * @returns Unix ms timestamps (empty when missing or when service role is unavailable)
 */
export async function loadRateLimitTimestamps(bucketKey: string): Promise<number[]> {
  const supabase = createServiceRoleClient()
  if (!supabase) {
    return []
  }

  const { data, error } = await supabase
    .from<RateLimitRow>(REPORT_INTAKE_RATE_LIMIT_TABLE)
    .select('hit_timestamps_ms')
    .eq('bucket_key', bucketKey)
    .maybeSingle()

  if (error) {
    console.error(
      JSON.stringify({
        scope: 'report-intake',
        level: 'error',
        error: 'rate_limit_load_failed',
        bucket_key: bucketKey,
        detail: error.message,
        at: new Date().toISOString()
      })
    )
    return []
  }

  const row = data as RateLimitRow | null
  if (!row?.hit_timestamps_ms?.length) {
    return []
  }
  return [...row.hit_timestamps_ms]
}

/**
 * Persists hit timestamps for a rate-limit bucket (upsert by bucket_key).
 *
 * @param bucketKey - Fingerprint hex or global GitHub-create key
 * @param timestamps - Unix ms hits to store
 */
export async function saveRateLimitTimestamps(
  bucketKey: string,
  timestamps: readonly number[]
): Promise<void> {
  const supabase = createServiceRoleClient()
  if (!supabase) {
    return
  }

  const row: RateLimitUpsertRow = {
    bucket_key: bucketKey,
    hit_timestamps_ms: [...timestamps],
    updated_at: new Date().toISOString()
  }
  const { error } = await supabase
    .from<RateLimitUpsertRow>(REPORT_INTAKE_RATE_LIMIT_TABLE)
    .upsert(row)

  if (error) {
    console.error(
      JSON.stringify({
        scope: 'report-intake',
        level: 'error',
        error: 'rate_limit_save_failed',
        bucket_key: bucketKey,
        detail: error.message,
        at: new Date().toISOString()
      })
    )
  }
}
