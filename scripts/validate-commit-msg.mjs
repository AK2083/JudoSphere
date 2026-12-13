/**
 * Validates a Conventional Commit subject (first non-comment line).
 * Rejects GitHub issue/PR title prefixes such as `Feature:` / `Bug:`.
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ALLOWED_TYPES = new Set([
  'feat',
  'fix',
  'refactor',
  'test',
  'docs',
  'chore',
  'perf',
  'ci',
  'build',
  'style',
  'revert'
])

/** @param {string} raw */
export function firstSubjectLine(raw) {
  for (const line of String(raw).split(/\r?\n/)) {
    const trimmed = line.trimEnd()
    if (!trimmed || trimmed.startsWith('#')) continue
    return trimmed.trim()
  }
  return ''
}

/**
 * @param {string} message
 * @returns {{ ok: true } | { ok: false, error: string }}
 */
export function validateCommitMessage(message) {
  const subject = firstSubjectLine(message)
  if (!subject) {
    return { ok: false, error: 'commit message subject is empty' }
  }

  const issueTitle = /^(Feature|Bug|Refactor|Spike|Workflow|Task)\s*:/i.exec(subject)
  if (issueTitle) {
    const prefix = issueTitle[1]
    const lower = prefix.toLowerCase()
    const hint = lower === 'feature' ? 'feat' : lower === 'bug' ? 'fix' : lower
    return {
      ok: false,
      error: `use Conventional Commits type "${hint}:" — not GitHub title "${prefix}:"`
    }
  }

  const conventional = /^([a-z]+)(\([^)]+\))?(!)?: (.+)$/.exec(subject)
  if (!conventional) {
    return {
      ok: false,
      error:
        'subject must match "<type>(optional-scope): <summary>" with a lowercase type (e.g. feat: …)'
    }
  }

  const type = conventional[1]
  if (!ALLOWED_TYPES.has(type)) {
    return {
      ok: false,
      error: `unknown type "${type}" — allowed: ${[...ALLOWED_TYPES].join(', ')}`
    }
  }

  if (!conventional[4].trim()) {
    return { ok: false, error: 'summary after ": " must not be empty' }
  }

  return { ok: true }
}

function runCli(msgFile) {
  const raw = fs.readFileSync(msgFile, 'utf8')
  const result = validateCommitMessage(raw)
  if (!result.ok) {
    console.error(`commit-msg: ${result.error}`)
    process.exit(1)
  }
}

const thisFile = path.resolve(fileURLToPath(import.meta.url))
const invoked = process.argv[1] ? path.resolve(process.argv[1]) : ''
if (invoked === thisFile) {
  const file = process.argv[2]
  if (!file) {
    console.error('usage: node scripts/validate-commit-msg.mjs <commit-msg-file>')
    process.exit(2)
  }
  runCli(file)
}
