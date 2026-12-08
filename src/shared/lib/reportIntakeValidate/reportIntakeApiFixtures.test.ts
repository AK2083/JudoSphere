import { readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { buildHostCacheStatus } from './buildHostCacheStatus'
import {
  buildFingerprintAggregateUpsert,
  buildReportIntakeEventInsert,
  foldOccurrenceCount
} from './persistReportIntake'
import {
  REPORT_INTAKE_ENTRY_BOUNDARY_MARKERS,
  REPORT_INTAKE_EXISTING_AGGREGATE,
  REPORT_INTAKE_FIXTURE_EVENT_ID,
  REPORT_INTAKE_GITHUB_CLIENT_BOUNDARY_MARKERS,
  REPORT_INTAKE_GITHUB_CREATE_BOUNDARY_MARKERS,
  REPORT_INTAKE_PERSIST_BOUNDARY_MARKERS,
  REPORT_INTAKE_RATE_GATE_BOUNDARY_MARKERS,
  REPORT_INTAKE_REJECT_FIXTURES,
  REPORT_INTAKE_REMOTE_REF_BOUNDARY_MARKERS,
  REPORT_INTAKE_VALID_WIRE_BODY
} from './reportIntakeApiFixtures'
import {
  REPORT_INTAKE_FUNCTION_ENTRY_PATH,
  REPORT_INTAKE_GITHUB_CLIENT_DENO_PATH,
  REPORT_INTAKE_GITHUB_CREATE_DENO_PATH,
  REPORT_INTAKE_PERSIST_DENO_PATH,
  REPORT_INTAKE_RATE_GATE_DENO_PATH,
  REPORT_INTAKE_REMOTE_REF_DENO_PATH
} from './reportIntakeValidateDocs'
import { validateReportWireBody, validateReportWireMethod } from './validateReportWire'

function repoRoot(): string {
  return path.resolve(import.meta.dirname, '../../../..')
}

function readRepo(relativePath: string): string {
  return readFileSync(path.join(repoRoot(), relativePath), 'utf8')
}

describe('reportIntakeApiFixtures — happy path validate + fold', () => {
  it('validates the documented happy-path wire body', () => {
    expect(validateReportWireMethod('POST')).toBeNull()
    const result = validateReportWireBody(REPORT_INTAKE_VALID_WIRE_BODY)
    expect(result).toEqual({ ok: true, payload: REPORT_INTAKE_VALID_WIRE_BODY })
  })

  it('builds the receipt insert and folds a new catalog row', () => {
    const insert = buildReportIntakeEventInsert(REPORT_INTAKE_VALID_WIRE_BODY)
    expect(insert.event_id).toBe(REPORT_INTAKE_FIXTURE_EVENT_ID)
    expect(insert.user_notes).toBe('mat 2')

    const created = buildFingerprintAggregateUpsert(REPORT_INTAKE_VALID_WIRE_BODY, null)
    expect(created).toEqual({
      fingerprint: REPORT_INTAKE_VALID_WIRE_BODY.fingerprint,
      occurrence_count: 2,
      status: 'new',
      remote_ref: null
    })
  })

  it('folds occurrence counts for an existing fingerprint (idempotent retry math)', () => {
    expect(foldOccurrenceCount(REPORT_INTAKE_EXISTING_AGGREGATE.occurrence_count, 2)).toBe(6)

    const folded = buildFingerprintAggregateUpsert(
      REPORT_INTAKE_VALID_WIRE_BODY,
      REPORT_INTAKE_EXISTING_AGGREGATE
    )
    expect(folded.occurrence_count).toBe(6)
    expect(folded.status).toBe('known')
    expect(folded.remote_ref).toBe('135')

    // Same event_id replay must not invent a second catalog identity — host-cache fields stay stable.
    const replayStatus = buildHostCacheStatus({
      ok: true,
      outcome: 'idempotent_replay',
      event_id: REPORT_INTAKE_VALID_WIRE_BODY.event_id,
      fingerprint: REPORT_INTAKE_VALID_WIRE_BODY.fingerprint,
      occurrence_count: folded.occurrence_count,
      status: folded.status,
      remote_ref: folded.remote_ref
    })
    expect(replayStatus.outcome).toBe('idempotent_replay')
    expect(replayStatus.occurrence_count).toBe(6)
    expect(replayStatus.remote_ref).toBe('135')
  })
})

describe('reportIntakeApiFixtures — reject paths', () => {
  it('covers wrong method, missing fields, and invalid bounds from the fixture catalog', () => {
    for (const fixture of REPORT_INTAKE_REJECT_FIXTURES) {
      if (fixture.method !== undefined && fixture.method.toUpperCase() !== 'POST') {
        expect(validateReportWireMethod(fixture.method), fixture.id).toEqual({
          ok: false,
          error: fixture.error
        })
        continue
      }

      expect(fixture.body, fixture.id).toBeDefined()
      const result = validateReportWireBody(fixture.body!)
      expect(result.ok, fixture.id).toBe(false)
      if (result.ok) continue
      expect(result.error, fixture.id).toBe(fixture.error)
      if (fixture.field !== undefined) {
        expect(result.field, fixture.id).toBe(fixture.field)
      }
    }
  })
})

describe('reportIntakeApiFixtures — Deno function boundary', () => {
  it('keeps Edge entry reject, rate-limit, and structured-error markers', () => {
    const entry = readRepo(REPORT_INTAKE_FUNCTION_ENTRY_PATH)
    for (const marker of REPORT_INTAKE_ENTRY_BOUNDARY_MARKERS) {
      expect(entry, marker).toContain(marker)
    }
    const rateGate = readRepo(REPORT_INTAKE_RATE_GATE_DENO_PATH)
    for (const marker of REPORT_INTAKE_RATE_GATE_BOUNDARY_MARKERS) {
      expect(rateGate, marker).toContain(marker)
    }
  })

  it('documents service-role-only writes and idempotent event_id fold in persist', () => {
    const persist = readRepo(REPORT_INTAKE_PERSIST_DENO_PATH)
    for (const marker of REPORT_INTAKE_PERSIST_BOUNDARY_MARKERS) {
      expect(persist, marker).toContain(marker)
    }
    expect(persist).toMatch(/service[_\s-]?role/i)
  })

  it('keeps GitHub client, remote_ref, and create-path markers server-side only', () => {
    const githubClient = readRepo(REPORT_INTAKE_GITHUB_CLIENT_DENO_PATH)
    for (const marker of REPORT_INTAKE_GITHUB_CLIENT_BOUNDARY_MARKERS) {
      expect(githubClient, marker).toContain(marker)
    }
    const remoteRef = readRepo(REPORT_INTAKE_REMOTE_REF_DENO_PATH)
    for (const marker of REPORT_INTAKE_REMOTE_REF_BOUNDARY_MARKERS) {
      expect(remoteRef, marker).toContain(marker)
    }
    const createIssue = readRepo(REPORT_INTAKE_GITHUB_CREATE_DENO_PATH)
    expect(createIssue).toContain('createFingerprintGitHubIssue')
    expect(createIssue).toContain("method: 'POST'")
    const persist = readRepo(REPORT_INTAKE_PERSIST_DENO_PATH)
    for (const marker of REPORT_INTAKE_GITHUB_CREATE_BOUNDARY_MARKERS) {
      expect(persist, marker).toContain(marker)
    }
    expect(persist).toContain('updateFingerprintGitHubIssue')
    expect(persist).toContain('applyGitHubIssueCreateRateGate')
    expect(persist).not.toContain("action: 'skip_mapped'")
  })
})
