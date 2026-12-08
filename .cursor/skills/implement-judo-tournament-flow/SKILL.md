---
name: implement-judo-tournament-flow
description: >-
  Guides feature work for organizer host flows and scoring-judge LAN clients in
  JudoSphere's offline-first Tauri model.
modeSlugs:
  - architect
  - code
---

# Skill: Implement Judo Tournament Flow

Use this skill when building competition-day workflows.

## Persona first

1. Read **Persona** from the workflow inject (Planning multi-select; fixed English names).
2. Consult rule `persona-decisions` before UX, copy, permissions, or host-vs-client splits.
3. If Persona is **Maintainer**, keep work operator-side (no fake hall UI). If Persona is `(unset)` with no audience, stay cross-cutting — do not invent a fake competition role.
4. Surface the active Persona in acceptance criteria and implementation notes when drafting or completing work.

## Role boundaries

Map injected Persona names to surfaces (see `project-overview.md` + `persona-decisions`):

1. **Tournament director** (organizer on Tauri host):
   - Starts the host app, manages the competition, serves the LAN UI.
   - Privileged operations run in Rust slices / host commands.

2. **Scoring judge** / often **List keeper** (intranet / browser):
   - Opens the host-provided website.
   - Limited to scoring/match / list actions allowed by the host.
   - Must not receive host secrets or elevate privileges in the browser alone.

3. **Weigh-in staff** / **Registration desk**:
   - Prefer host or host-backed UI unless the Feature explicitly defines another surface.
   - Minimize PII in URLs and client storage.

4. **Competitor** / **Spectator** (audience / participants):
   - Out of scope for product portals — do not build spectator/competitor apps unless product scope changes.
   - Persona may still appear on Features for awareness only.

5. **Coach** / **Setup crew** / **Catering**:
   - Only when the Feature explicitly includes them; otherwise do not invent in-app surfaces.

## Execution rules

- Keep domain logic in Tauri slices and shared domain types; keep Vue presentation thin.
- Offline-first: core flows must work without cloud.
- Use Tailwind `@shared/ui` for UI consistency.
- Segment routes/permissions by Persona; do not leak Tournament-director-only controls to Scoring judge / List keeper clients.
