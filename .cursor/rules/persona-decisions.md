---
description: Consult Planning Persona before UX, permission, host-vs-client, and copy decisions
alwaysApply: true
---

# Persona-aware product decisions

Before UX layout, copy, permissions, or host-vs-LAN-client choices, **read Persona** from the Feature/Task workflow inject (`Persona: **…** (from …)` next to Feature/Task ids). Option names are fixed English labels on the Planning/Roadmap `Persona` multi-select (`projectPersonaFieldName`, default `Persona`) — do not invent alternate names.

Do **not** default to a generic “user”. Prefer the injected Persona(s). If several are set, satisfy all listed roles or say which tradeoff you chose.

## Map Persona → surface (align with `project-overview.md`)

| Persona (fixed name)    | Primary surface                                                 | Decision constraints                                                                                       |
| ----------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| **Tournament director** | Tauri **host**                                                  | Organizer/tournament-director flows; privileged ops stay in host commands; serves LAN UI                   |
| **Registration desk**   | Usually **host** (or host-backed desk UI)                       | Check-in/entries; no browser-only privilege escalation                                                     |
| **Weigh-in staff**      | Host or limited client as Feature scope says                    | Weigh-in recording; minimize PII exposure                                                                  |
| **Scoring judge**       | **LAN / browser** client                                        | Scoring/match actions only; no host secrets; no organizer-only controls                                    |
| **List keeper**         | LAN client and/or host as Feature scope says                    | Bout lists / score sheets; same secrecy rules as scoring judge when on LAN                                 |
| **Coach**               | Out of product core unless Feature explicitly includes coach UI | Do not invent coach portals without Feature scope                                                          |
| **Setup crew**          | Operational / non-app or host ops notes                         | Rarely in-app; avoid fake “setup” product surfaces                                                         |
| **Catering**            | Non-app / ops                                                   | Not a software role unless Feature says otherwise                                                          |
| **Competitor**          | Product **out of scope** for portals (see project-overview)     | May appear on Features for awareness; do not build competitor-facing product without explicit scope change |
| **Spectator**           | Product **out of scope**                                        | Same as audience — no spectator portals unless scope changes                                               |

Host vs client shorthand from project-overview: **Tournament director** ≈ organizer on host; **Scoring judge** (and often **List keeper**) ≈ intranet browser client.

## Unset / workflow / infra Features

When Persona is **`(unset)`**, or the Feature is clearly infra/logging/release/workflow tooling (no competition-day operator), do **not** force a competition-day role. Treat as **cross-cutting**: keep changes role-neutral, document assumptions, and still avoid leaking host privileges to any LAN UI you touch.

Multi-select may combine roles (e.g. Tournament director + Weigh-in staff). Design for that combination; do not silently drop a selected Persona.

## Skills

When drafting or briefing Features/Tasks (`create-feature-tasks`, `brief-active-task`, `implement-judo-tournament-flow`), **surface Persona** in the briefing and in acceptance criteria so implementers inherit the same constraints.
