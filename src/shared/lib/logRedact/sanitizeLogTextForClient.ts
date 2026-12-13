/**
 * LAN / Vitest console redaction aligned with host `sanitize_log_text` + `config/log-redact.json`.
 * Durable logs and exports are sanitized again on the Tauri host — this mirror is for client consoles only.
 */
import logRedact from '@config/log-redact.json' with { type: 'json' }

/** Placeholder for redacted secrets and PII in client console output. */
export const REDACTED = '[REDACTED]'

const BEARER_TOKEN = /\bBearer\s+[A-Za-z0-9._\-+=/]+/gi
const JWT = /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g
const EMAIL_SHAPE = /\b[A-Z0-9._%+\-]+@[A-Z0-9.\-]+\.[A-Z]{2,}\b/gi
const PHONE_SHAPE = /(?<!\d)\+?\d[\d\s()./\-]{7,}\d(?!\d)/g
const ISO_DATE_SHAPE = /\b(19|20)\d{2}-\d{2}-\d{2}\b/g

const LABELED_VALUE_GENERIC = String.raw`(\s*[:=]\s*)(?:"([^"]*)"|'([^']*)'|([^\s"',;}\]]+))`
const LABELED_VALUE_PHONE = String.raw`(\s*[:=]\s*)(?:"([^"]*)"|'([^']*)'|([+\d][\d\s./()-]{5,}))`
const LABELED_VALUE_NAME = String.raw`(\s*[:=]\s*)(?:"([^"]*)"|'([^']*)'|([A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ'\-]*(?:\s+[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ'\-]*){0,3}))`

function escapeRegexLabel(label: string): string {
  return label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function labeledRegex(labels: readonly string[], valuePattern: string): RegExp {
  const alternation = labels.map(escapeRegexLabel).join('|')
  return new RegExp(`\\b(${alternation})\\b${valuePattern}`, 'gi')
}

const labeledSecret = labeledRegex(logRedact.labels.secret, LABELED_VALUE_GENERIC)
const labeledName = labeledRegex(logRedact.labels.name, LABELED_VALUE_NAME)
const labeledEmail = labeledRegex(logRedact.labels.email, LABELED_VALUE_GENERIC)
const labeledPhone = labeledRegex(logRedact.labels.phone, LABELED_VALUE_PHONE)
const labeledDob = labeledRegex(logRedact.labels.dob, LABELED_VALUE_GENERIC)

function normalizeSensitiveKey(raw: string): string {
  return raw.trim().toLowerCase().replace(/-/g, '_')
}

const sensitiveJsonKeys = new Set(
  [
    ...logRedact.labels.secret,
    ...logRedact.labels.name,
    ...logRedact.labels.phone,
    ...logRedact.labels.dob,
    ...logRedact.labels.email,
    ...logRedact.jsonOnlyKeys
  ].map(normalizeSensitiveKey)
)

function isSensitiveJsonKey(key: string): boolean {
  return sensitiveJsonKeys.has(normalizeSensitiveKey(key))
}

type Jsonish = string | number | boolean | null | Jsonish[] | { [key: string]: Jsonish }

function sanitizeJsonValue(value: Jsonish): Jsonish {
  if (Array.isArray(value)) {
    return value.map(sanitizeJsonValue)
  }
  if (value !== null && typeof value === 'object') {
    const out: { [key: string]: Jsonish } = {}
    for (const [key, child] of Object.entries(value)) {
      out[key] = isSensitiveJsonKey(key) ? REDACTED : sanitizeJsonValue(child)
    }
    return out
  }
  if (typeof value === 'string') {
    return sanitizeLogTextForClient(value)
  }
  return value
}

function replaceLabeled(input: string, pattern: RegExp): string {
  return input.replace(
    pattern,
    (_match, key: string, sep: string, dq?: string, sq?: string, _plain?: string) => {
      if (dq !== undefined) {
        return `${key}${sep}"${REDACTED}"`
      }
      if (sq !== undefined) {
        return `${key}${sep}'${REDACTED}'`
      }
      return `${key}${sep}${REDACTED}`
    }
  )
}

/**
 * Sanitize log text before writing to a browser console (LAN / Vitest / Storybook).
 * @param input - Raw log line from the UI.
 * @returns Redacted text safe to print locally.
 */
export function sanitizeLogTextForClient(input: string): string {
  let out = input.replace(BEARER_TOKEN, `Bearer ${REDACTED}`)
  out = out.replace(JWT, REDACTED)
  out = replaceLabeled(out, labeledSecret)
  out = replaceLabeled(out, labeledName)
  out = replaceLabeled(out, labeledEmail)
  out = out.replace(EMAIL_SHAPE, REDACTED)
  out = replaceLabeled(out, labeledPhone)
  out = out.replace(PHONE_SHAPE, REDACTED)
  out = replaceLabeled(out, labeledDob)
  out = out.replace(ISO_DATE_SHAPE, REDACTED)
  return out
}

/**
 * Soft-scan for bare email shapes in free text (feedback notes caution).
 * @param text - User-entered notes or similar free text.
 * @returns Whether an email-like substring was detected.
 */
export function logTextLikelyContainsEmail(text: string): boolean {
  EMAIL_SHAPE.lastIndex = 0
  return EMAIL_SHAPE.test(text)
}

/**
 * Sanitize a structured extract: JSON when parseable, otherwise plain text rules.
 * @param raw - Host log excerpt or similar payload.
 * @returns Redacted JSON string or redacted plain text.
 */
export function sanitizeStructuredExtractForClient(raw: string): string {
  try {
    return JSON.stringify(sanitizeJsonValue(JSON.parse(raw) as Jsonish))
  } catch {
    return sanitizeLogTextForClient(raw)
  }
}
