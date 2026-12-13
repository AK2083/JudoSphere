import { beforeEach, describe, expect, it, vi } from 'vitest'

const openExternalUrl = vi.hoisted(() => vi.fn(async () => undefined))

vi.mock('@tauri-apps/plugin-opener', () => ({
  openUrl: openExternalUrl
}))

import { assertOpenableUrl, openUrl } from './opener'

describe('assertOpenableUrl', () => {
  it('accepts https URLs with a host', () => {
    const parsed = assertOpenableUrl('https://example.com/path?q=1')
    expect(parsed.protocol).toBe('https:')
    expect(parsed.hostname).toBe('example.com')
  })

  it('rejects invalid URLs', () => {
    expect(() => assertOpenableUrl('not a url')).toThrow('invalid URL')
  })

  it('rejects non-https schemes', () => {
    expect(() => assertOpenableUrl('http://example.com')).toThrow('URL scheme not allowed: http')
    expect(() => assertOpenableUrl('file:///etc/passwd')).toThrow('URL scheme not allowed: file')
    expect(() => assertOpenableUrl('javascript:alert(1)')).toThrow(
      'URL scheme not allowed: javascript'
    )
  })

  it('rejects https without a host', () => {
    expect(() => assertOpenableUrl('https://')).toThrow()
  })
})

describe('openUrl', () => {
  beforeEach(() => {
    openExternalUrl.mockReset()
    openExternalUrl.mockResolvedValue(undefined)
  })

  it('forwards allowed https URLs to the plugin', async () => {
    await openUrl('https://judosphere.example/docs')
    expect(openExternalUrl).toHaveBeenCalledWith('https://judosphere.example/docs')
  })

  it('does not call the plugin for rejected schemes', async () => {
    await expect(openUrl('file:///tmp/x')).rejects.toThrow('URL scheme not allowed: file')
    expect(openExternalUrl).not.toHaveBeenCalled()
  })
})
