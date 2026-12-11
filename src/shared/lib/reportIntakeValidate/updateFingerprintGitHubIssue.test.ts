import { describe, expect, it, vi } from 'vitest'

import type { GitHubFetch } from './createFingerprintGitHubIssue'
import { GITHUB_GATE_DEFAULT_API_BASE_URL } from './reportIntakeGitHubTypes'
import { updateFingerprintGitHubIssue } from './updateFingerprintGitHubIssue'

const CONFIG = {
  token: 'secret-token',
  owner: 'AK2083',
  repo: 'JudoSphere',
  apiBaseUrl: GITHUB_GATE_DEFAULT_API_BASE_URL,
  stage: 'production' as const
}

describe('updateFingerprintGitHubIssue', () => {
  it('POSTs a comment on the mapped issue and never creates a new issue', async () => {
    const fetchImpl = vi.fn<GitHubFetch>(async (url, init) => {
      expect(url).toBe('https://api.github.com/repos/AK2083/JudoSphere/issues/135/comments')
      expect(init?.method).toBe('POST')
      expect(init?.headers?.Authorization).toBe('Bearer secret-token')
      const body = JSON.parse(String(init?.body)) as { body: string }
      expect(body.body).toContain('sighting')
      return { ok: true, status: 201, json: async () => ({ id: 1 }) }
    })

    await expect(
      updateFingerprintGitHubIssue(CONFIG, 135, '## Report intake sighting', fetchImpl)
    ).resolves.toEqual({ ok: true, issueNumber: 135 })
    expect(fetchImpl).toHaveBeenCalledOnce()
  })

  it('rejects invalid issue numbers and maps fetch failures', async () => {
    await expect(updateFingerprintGitHubIssue(CONFIG, 0, 'x')).resolves.toEqual({
      ok: false,
      error: 'github_update_invalid_issue'
    })

    await expect(
      updateFingerprintGitHubIssue(CONFIG, 9, 'x', async () => {
        throw new Error('network')
      })
    ).resolves.toEqual({ ok: false, error: 'github_update_failed' })

    await expect(
      updateFingerprintGitHubIssue(CONFIG, 9, 'x', async () => ({
        ok: false,
        status: 404,
        json: async () => ({ message: 'missing' })
      }))
    ).resolves.toEqual({ ok: false, error: 'github_update_failed', status: 404 })
  })

  it('fails closed when no fetch implementation is available', async () => {
    const previous = globalThis.fetch
    // @ts-expect-error intentional delete for coverage
    delete globalThis.fetch
    try {
      await expect(updateFingerprintGitHubIssue(CONFIG, 3, 'x')).resolves.toEqual({
        ok: false,
        error: 'github_update_failed'
      })
    } finally {
      globalThis.fetch = previous
    }
  })
})
