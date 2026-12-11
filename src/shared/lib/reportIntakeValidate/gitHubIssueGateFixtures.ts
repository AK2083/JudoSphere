/**
 * Documented fixtures for GitHub issue gate paths (Task #164): create, update, create-rate gate.
 */

import { decideGitHubIssueMapping } from './attachGitHubIssueMapping'
import { evaluateGitHubIssueCreateRateGate } from './evaluateGitHubIssueCreateRateGate'
import { GITHUB_ISSUE_CREATE_RATE_MAX } from './gitHubIssueCreateRateGateTypes'
import type { ReportWireBugPayload } from './reportWireTypes'

/** Sample payload for gate fixtures. */
export const GITHUB_ISSUE_GATE_FIXTURE_PAYLOAD: ReportWireBugPayload = {
  kind: 'bug',
  contract_version: 1,
  event_id: '550e8400-e29b-41d4-a716-446655440000',
  fingerprint: 'a3f1c8e29b4d7a6e5f0c1d2e3b4a59687766554433221100ffeeddccbbaa9988',
  occurrence: 1,
  log_excerpt: '{}',
  app_version: '0.0.0'
}

/** Identifier for one documented GitHub issue-gate fixture path. */
export type GitHubIssueGateFixtureId = 'unmapped_create' | 'mapped_update' | 'create_rate_limited'

/** One create/update gate fixture used by Vitest regression checks. */
export type GitHubIssueGateFixture = {
  id: GitHubIssueGateFixtureId
  /** Expected mapping decision action (create gate deny is checked separately). */
  expectedAction: 'create' | 'update'
  remoteRef: string | null
  occurrenceCount: number
}

/** Catalog of create vs update decision fixtures (no network). */
export const GITHUB_ISSUE_GATE_DECISION_FIXTURES: readonly GitHubIssueGateFixture[] = [
  {
    id: 'unmapped_create',
    expectedAction: 'create',
    remoteRef: null,
    occurrenceCount: 1
  },
  {
    id: 'mapped_update',
    expectedAction: 'update',
    remoteRef: '135',
    occurrenceCount: 4
  }
] as const

/**
 * Runs decision fixtures: unmapped → create, mapped → update (no duplicate create).
 *
 * @param fixtures - Catalog to evaluate (defaults to documented fixtures)
 * @returns List of fixture ids that failed (empty when all pass)
 */
export function runGitHubIssueGateDecisionFixtures(
  fixtures: readonly GitHubIssueGateFixture[] = GITHUB_ISSUE_GATE_DECISION_FIXTURES
): string[] {
  const failures: string[] = []
  for (const fixture of fixtures) {
    const decision = decideGitHubIssueMapping(
      fixture.remoteRef,
      GITHUB_ISSUE_GATE_FIXTURE_PAYLOAD,
      fixture.occurrenceCount
    )
    if (decision.action !== fixture.expectedAction) {
      failures.push(fixture.id)
      continue
    }
    if (fixture.expectedAction === 'update' && decision.action === 'update') {
      if (decision.issueNumber !== 135) {
        failures.push(fixture.id)
      }
    }
  }
  return failures
}

/**
 * Asserts the create-rate gate engages when the burst budget is full.
 *
 * @param nowMs - Fixed clock for the fixture
 * @returns True when the gate denies create
 */
export function gitHubIssueCreateRateGateEngages(nowMs: number = 60_000): boolean {
  const filled = Array.from({ length: GITHUB_ISSUE_CREATE_RATE_MAX }, (_, i) => nowMs - 100 * i)
  const decision = evaluateGitHubIssueCreateRateGate(filled, nowMs)
  return decision.allow === false && decision.error === 'github_create_rate_limited'
}
