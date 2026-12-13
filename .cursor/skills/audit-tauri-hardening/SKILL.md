---
name: audit-tauri-hardening
description: >-
  Audits Tauri host configuration, CSP/capabilities, and frontend bridge
  boundaries against desktop security best practices.
modeSlugs:
  - security
---

# Skill: Tauri Hardening Auditor

Use this skill in Security Mode to audit Tauri configuration and host/frontend boundaries (replaces Electron hardening).

## Inspection checklist

1. **Capabilities:** Review `src-tauri/capabilities/` — grant only required permissions.
2. **CSP / dangerous remote content:** Ensure the webview does not load untrusted remote scripts by default.
3. **Bridge leakage:** Frontend must talk to the host only through `@shared/api` facades; no raw privileged Node/Electron APIs.
4. **Command surface:** Tauri commands are explicit, validated, and least-privilege.
5. **No Electron assumptions:** Ignore `contextIsolation` / `nodeIntegration` / preload checks — they do not apply.

## Output format

Write the **user-facing audit report in German**. Keep file paths and code identifiers unchanged. Use severity labels `Kritisch` / `Hoch` / `Mittel` / `Niedrig` / `Hinweis`.

List flaws with file paths, lines, severity, and recommended fixes.

## GitHub filing (recurring cycle)

When filing findings for the recurring cycle ([#54](https://github.com/AK2083/JudoSphere/issues/54), runbook `docs/recurring-audit-cycle.md`):

- Open **exactly one** GitHub **Bug** for this skill if there are findings (never one Bug per finding).
- Put **all** findings in that Bug body as numbered sections (`### 1. …`, `### 2. …`, …).
- Bug **title and body must be English**. Severity in the Bug: `Critical` / `High` / `Medium` / `Low` / `Note`.
- Title shape: `Bug: audit-tauri-hardening — cycle findings <YYYY-MM-DD>`.
- Relate the Bug to **#54**. Do not relate Tasks to Bugs unless asked.
- If there are no findings, do not open a Bug; say “no findings” in the cycle summary / chat report.
