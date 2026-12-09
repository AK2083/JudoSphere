---
description: Consult Planning Persona before UX, permission, host-vs-client, and copy decisions
alwaysApply: true
---

# Persona-aware product decisions

Before UX layout, copy, permissions, or host-vs-LAN-client choices, **read Persona** from the Feature/Task workflow inject (`Persona: **…** (from …)` next to Feature/Task ids). Option names are fixed English labels on the Planning/Roadmap `Persona` multi-select (`projectPersonaFieldName`, default `Persona`) — do not invent alternate names.

Do **not** default to a generic “user”. Prefer the injected Persona(s). If several are set, satisfy all listed roles or say which tradeoff you chose.

## Map Persona → surface (align with `project-overview.md`)

SSOT: `.workflow/feature-task/personas.json` (do not edit the table by hand — run `sync_personas.py render`).

<!-- personas:generated:start -->

| Persona                 | Summary                                   | Typical surface                                                 | Implementation constraints                                                                                                          |
| ----------------------- | ----------------------------------------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| **Maintainer**          | Product/ops owner outside competition day | Operator-side tooling and docs (not hall UI)                    | No hall-staff Supabase/GitHub login; keep service-role and tokens server-side; do not invent competition-day UI for maintainer work |
| **Tournament director** | Runs competition day on the host          | Tauri **host**                                                  | Organizer/tournament-director flows; privileged ops stay in host commands; serves LAN UI                                            |
| **Registration desk**   | Athlete check-in and entries              | Usually **host** (or host-backed desk UI)                       | Check-in/entries; no browser-only privilege escalation                                                                              |
| **Weigh-in staff**      | Official weigh-in                         | Host or limited client as Feature scope says                    | Weigh-in recording; minimize PII exposure                                                                                           |
| **Scoring judge**       | Scores matches (LAN / browser client)     | **LAN / browser** client                                        | Scoring/match actions only; no host secrets; no organizer-only controls                                                             |
| **List keeper**         | Bout lists and score sheets               | LAN client and/or host as Feature scope says                    | Bout lists / score sheets; same secrecy rules as scoring judge when on LAN                                                          |
| **Coach**               | Coaches athletes at the event             | Out of product core unless Feature explicitly includes coach UI | Do not invent coach portals without Feature scope                                                                                   |
| **Setup crew**          | Mats, tables, venue setup/teardown        | Operational / non-app or host ops notes                         | Rarely in-app; avoid fake “setup” product surfaces                                                                                  |
| **Catering**            | Food and drinks for the event             | Non-app / ops                                                   | Not a software role unless Feature says otherwise                                                                                   |
| **Competitor**          | Athlete competing                         | Product **out of scope** for portals (see project-overview)     | May appear on Features for awareness; do not build competitor-facing product without explicit scope change                          |
| **Spectator**           | Audience (not an operational role)        | Product **out of scope**                                        | Same as audience — no spectator portals unless scope changes                                                                        |

_Generated from `.workflow/feature-task/personas.json`. Edit the JSON, then run `python3 .workflow/feature-task/sync_personas.py render`._
<!-- personas:generated:end -->

Host vs client shorthand from project-overview: **Tournament director** ≈ organizer on host; **Scoring judge** (and often **List keeper**) ≈ intranet browser client.

## Maintainer vs competition-day vs unset

When the Feature/Bug audience is **maintainer / operator** (cloud intake, schema, GitHub gate, releases, operator docs), set Persona to **Maintainer** — do not leave it unset and do not invent a hall role.

When Persona is **`(unset)`** only for truly audience-free meta/workflow glue with no stated role, treat as **cross-cutting**: keep changes role-neutral, document assumptions, and still avoid leaking host privileges to any LAN UI you touch.

Multi-select may combine roles (e.g. Tournament director + Weigh-in staff, or Maintainer + Tournament director when both care). Design for that combination; do not silently drop a selected Persona.

## Skills

When drafting or briefing Features/Tasks (`create-feature-tasks`, `brief-active-task`, `implement-judo-tournament-flow`), **surface Persona** in the briefing and in acceptance criteria so implementers inherit the same constraints.
