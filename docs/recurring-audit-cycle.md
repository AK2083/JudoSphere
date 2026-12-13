# Recurring security, privacy & a11y audit cycle

**Audience:** Persona **Maintainer** (operator / maintainer work — not competition-day hall roles).  
**Anchor issue:** [#54](https://github.com/AK2083/JudoSphere/issues/54) (`recurring`). Reopen #54 at the start of each pass if it was closed after the previous cycle.

This runbook is the single place that lists which in-repo audits belong in the cycle, how to file findings, and when a skill may be skipped. Skills live under `.cursor/skills/`; do not invent a parallel checklist elsewhere.

## Skills in scope

Run **all** of the following against the current tree on every cycle (unless a skip is justified — see below):

| Skill                             | Focus                                                 |
| --------------------------------- | ----------------------------------------------------- |
| `audit-auth-security`             | Auth, sessions, host guards, role mutation            |
| `audit-tauri-hardening`           | Capabilities, CSP, bridge boundaries                  |
| `audit-supabase-rls`              | RLS policies, API key placement                       |
| `audit-data-privacy`              | Minimization, PII in logs, minors, mock data          |
| `audit-third-party-data-transfer` | Exports / external payloads & authorization           |
| `audit-legal-disclaimers`         | Illegal compliance claims, operator notices, licenses |
| `audit-ui-accessibility`          | WCAG/a11y, ARIA, keyboard, responsive UI              |

Paths: `.cursor/skills/<skill-name>/SKILL.md`.

## Default deliverable

- For **each audit skill that has findings**, open **exactly one** GitHub **Bug** that lists **all** findings for that skill in the issue body (numbered sections). Do **not** open one Bug per finding — that floods the Planning board.
- If a skill has **no** findings, do not open a Bug for it; note “no findings” in the cycle summary.
- Do **not** silently fix findings in the audit pass unless explicitly asked. Issues first; remediation follows the normal Feature/Task workflow.
- Relate each audit Bug back to **#54** (`Relates to` / GraphQL `addRelatesTo`). Do **not** relate Tasks to Bugs unless the Maintainer asks.
- **Bug issue title and body must be English** (paths and code identifiers stay as in the repo). Chat/audit report prose to the Maintainer may stay **German**, per each skill’s output rules.

## Audit Bug template (one per skill)

**Title shape:** `Bug: <skill-name> — cycle findings <YYYY-MM-DD>`

Issue body should include:

| Section            | Purpose                                                                             |
| ------------------ | ----------------------------------------------------------------------------------- |
| **Skill**          | Which `audit-*` skill produced the findings                                         |
| **Cycle date**     | Date of this audit pass                                                             |
| **Link to #54**    | Back-reference to the recurring cycle anchor                                        |
| **Findings (1…n)** | For each finding: short title, severity/risk, affected paths, suggested remediation |

Severity labels in Bugs (English only): **Critical** / **High** / **Medium** / **Low** / **Note**.

Within the issue, enumerate findings as `### 1. …`, `### 2. …`, etc., so remediation can later split into Tasks without reopening dozens of Bugs.

## Skips

Skip a skill **only** when its domain is clearly not applicable for that revision (for example: no Supabase/RLS changes and no remote schema in scope for an otherwise local-only pass — and only when the skill’s domain is genuinely absent).

When you skip:

1. Do not invent findings for that skill.
2. Record the skip (skill name + short reason) in the **cycle summary** comment on #54.

## End of cycle

After all skills have been run or skipped:

1. Comment on **#54** with: date, skills run, **one Bug number per skill** (or “no findings” / skip reason), and skips with reasons.
2. Update the cycle checklist on #54 to match what completed in this pass.
3. Leave or re-apply the `recurring` label so the next pass is obvious.
4. Do **not** close #54 solely because one cycle finished, unless the Maintainer deliberately parks the anchor until the next scheduled pass (then reopen next time).

## Prerequisites

- Cursor agent skills available in-repo (`.cursor/skills/audit-*`)
- `gh` authenticated with rights to create issues and comment on #54
- Related path baseline: Cursor-only agent config ([#53](https://github.com/AK2083/JudoSphere/issues/53), closed)
