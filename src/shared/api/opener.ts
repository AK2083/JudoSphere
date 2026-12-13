import { openUrl as openExternalUrl } from '@tauri-apps/plugin-opener'

/** Schemes the shared facade may hand to the opener plugin. */
const ALLOWED_URL_SCHEMES = new Set(['https:'])

/**
 * Parses and validates a URL for system open (https only).
 * Rejects `file:`, `javascript:`, `http:`, and other unexpected schemes.
 *
 * @param url - Absolute URL candidate.
 * @returns Parsed URL when allowed.
 * @throws Error when the URL is invalid or the scheme/host is not allowed.
 */
export function assertOpenableUrl(url: string): URL {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    throw new Error('invalid URL')
  }

  if (!ALLOWED_URL_SCHEMES.has(parsed.protocol)) {
    throw new Error(`URL scheme not allowed: ${parsed.protocol.replace(/:$/, '')}`)
  }

  if (!parsed.hostname) {
    throw new Error('URL host required')
  }

  return parsed
}

/**
 * Opens a URL with the system default application after scheme/host checks.
 *
 * @param url - Absolute https URL to open.
 * @returns Promise that resolves when the opener finishes.
 */
export async function openUrl(url: string): Promise<void> {
  assertOpenableUrl(url)
  await openExternalUrl(url)
}
