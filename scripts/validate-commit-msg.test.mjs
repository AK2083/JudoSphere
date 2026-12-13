import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { firstSubjectLine, validateCommitMessage } from './validate-commit-msg.mjs'

describe('validateCommitMessage', () => {
  it('accepts conventional subjects', () => {
    assert.equal(validateCommitMessage('feat: add feedback kind tabs').ok, true)
    assert.equal(validateCommitMessage('feat(log): forward errors\n\nRefs #91\n').ok, true)
    assert.equal(validateCommitMessage('fix!: breaking session guard').ok, true)
  })

  it('rejects GitHub issue title prefixes', () => {
    const feature = validateCommitMessage(
      'Feature: Feedback form kind tabs (bug vs feature request) (#184)'
    )
    assert.equal(feature.ok, false)
    assert.match(String(feature.error), /feat:/)

    const bug = validateCommitMessage('Bug: crash on send')
    assert.equal(bug.ok, false)
    assert.match(String(bug.error), /fix:/)

    const refactor = validateCommitMessage('Refactor: extract helpers')
    assert.equal(refactor.ok, false)
    assert.match(String(refactor.error), /refactor:/)
  })

  it('rejects empty or malformed subjects', () => {
    assert.equal(validateCommitMessage('').ok, false)
    assert.equal(validateCommitMessage('# only a comment\n').ok, false)
    assert.equal(validateCommitMessage('just a freeform subject').ok, false)
    assert.equal(validateCommitMessage('Feat: wrong capitalization').ok, false)
  })

  it('reads the first non-comment line', () => {
    assert.equal(firstSubjectLine('# comment\n\nfeat: ok\n'), 'feat: ok')
  })
})
