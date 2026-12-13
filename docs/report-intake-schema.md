# Report intake schema (Supabase)

Maintainer-facing description of the cloud intake tables for crash/feedback reports (Feature **#135**). Local SQLite on the hall host remains the offline source of truth; this schema is only for optional online intake.

Persona: **Maintainer** — operator-side triage and docs; not a competition-day hall UI.

## Write model

1. The desktop host POSTs the [report upload contract](./report-upload-contract.md) to the Edge Function `/functions/v1/report-intake` using the project **anon** key only.
2. The Edge Function validates the payload.
3. Persists with the **service role** (server secret). The service role bypasses RLS; table grants are explicit for that role.
4. Direct Data API access for `anon` / `authenticated` is **revoked**. Organizer Supabase Auth is **not** required.

While pre-production, schema + RLS live in one squashed migration: `supabase/migrations/*_report_intake_schema.sql`. Edit that file in place instead of stacking new scripts until a real remote has applied it.

Local `supabase/config.jsonc` sets `api.auto_expose_new_tables` to **`false`** so new `public` objects need explicit `GRANT`s before they appear on the Data API (same hygiene as production).

## Tables

Two tables, two jobs:

| Table                           | Job                                                                                                                                  |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `report_intake_events`          | **Receipt log** — keep every accepted upload as its own row (what was sent, when, with which log excerpt).                           |
| `report_fingerprint_aggregates` | **Bug catalog** — one row per distinct fingerprint so maintainers can track “is this crash known?” without re-reading every receipt. |

They are linked by `fingerprint`, not by a foreign key: many receipts can share one catalog entry. The Edge Function (later Feature work) writes a receipt and upserts the matching catalog row in the same intake path.

**Timestamps:** all time columns use Postgres `timestamptz`. Postgres stores them as an absolute UTC instant (no hall locale, no winter/summer time on the server). Defaults such as `now()` are likewise UTC wall-clock on the database. Wire/examples use ISO-8601 with a `Z` suffix. Local display (CET/CEST, organizer timezone, etc.) is a client concern only — never rewrite stored rows for DST.

### Kind routing (bug vs feature_request)

| Wire `kind`       | Rate gate                     | Catalog fold (`report_fingerprint_aggregates`) | GitHub issue type | Where `remote_ref` is stored                             |
| ----------------- | ----------------------------- | ---------------------------------------------- | ----------------- | -------------------------------------------------------- |
| `bug` (default)   | Per-fingerprint burst gate    | Yes                                            | **Bug**           | Catalog row (`report_fingerprint_aggregates.remote_ref`) |
| `feature_request` | Skipped (no fingerprint fold) | No                                             | **Feature**       | Receipt row (`report_intake_events.remote_ref`)          |

Feature receipts still store a **synthetic** fingerprint (`fe…` hex derived from `event_id`) so the host-cache JSON shape and `fingerprint NOT NULL` stay stable — that value is **not** used for crash dedupe.

### `report_intake_events` — receipt log

**Purpose:** Store each successful upload as an immutable-enough intake record. This is the audit trail and the place where the concrete payload lives (`log_excerpt`, notes, app version). Retries of the same local feedback draft must not create a second receipt: `event_id` is unique and equals the host draft id.

**Not for:** maintainer workflow state (`new` / `known` / …). That lives only in the aggregates table.

| Column                  | Type        | Description                                                                                                                    | Example                                                            |
| ----------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| `id`                    | uuid        | Server primary key for this receipt (`gen_random_uuid()` / UUID v4 by default; the Edge Function may insert a UUIDv7 instead). | `0193f0a2-7c3d-7b8e-9f1a-2b3c4d5e6f70`                             |
| `event_id`              | uuid        | Idempotent key = local feedback draft id from the hall host; same value on retry folds into one row (`UNIQUE`).                | `550e8400-e29b-41d4-a716-446655440000`                             |
| `intake_kind`           | text        | `bug` \| `feature_request` (default `bug`).                                                                                    | `feature_request`                                                  |
| `fingerprint`           | text        | Bugs: host SHA-256 hex. Features: synthetic `fe…` hex from `event_id` (not catalog-folded).                                    | `a3f1c8e29b4d7a6e5f0c1d2e3b4a59687766554433221100ffeeddccbbaa9988` |
| `occurrence`            | integer     | Bugs: local gate count (`>= 1`). Features: always `1`.                                                                         | `2`                                                                |
| `contract_version`      | integer     | Version of the [upload contract](./report-upload-contract.md) this payload followed; must be at least `1`.                     | `1`                                                                |
| `log_excerpt`           | text        | Compact JSON log extract from the host; already sanitized before upload (no separate raw-excerpt column).                      | `{"lines":["boom"]}`                                               |
| `app_version`           | text        | SemVer of the hall host that prepared the report.                                                                              | `0.0.0`                                                            |
| `user_notes`            | text        | Optional organizer free-text; null when the wire payload omitted blank notes.                                                  | `mat 2 crashed after weigh-in`                                     |
| `title` / `description` | text        | Feature-request fields only (`title` + `description` required on wire; null on bug receipts).                                  | `Weigh-in queue on LAN client`                                     |
| `remote_ref`            | text        | Feature-request → GitHub Feature issue number string; bugs leave this null and use the catalog instead.                        | `178`                                                              |
| `received_at`           | timestamptz | Absolute UTC instant when intake accepted this receipt (defaults to `now()`).                                                  | `2026-12-05T14:22:00Z`                                             |

**Constraints:** primary key on `id`; unique on `event_id`; `occurrence >= 1`; `contract_version >= 1`; several columns `NOT NULL` as in the migration.

**Indexes:** `fingerprint` (list receipts for one bug); `received_at DESC` (recent-first browsing).

### `report_fingerprint_aggregates` — bug catalog

**Purpose:** One folded row per fingerprint for maintainer triage and later sync back to the hall host (“this crash is already known / tracked as issue X”). `occurrence_count` and `first_seen` come from intake folding; `status` and `remote_ref` are the catalog fields the host will eventually pull down.

**Not for:** storing the full upload body or “when was this last reported?” — excerpts/notes live on `report_intake_events`; latest activity is `max(received_at)` on those receipts (no denormalized `last_seen` on the catalog).

| Column             | Type        | Description                                                                                                                    | Example                                                            |
| ------------------ | ----------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| `fingerprint`      | text        | Primary key; one catalog entry per distinct SHA-256 fingerprint.                                                               | `a3f1c8e29b4d7a6e5f0c1d2e3b4a59687766554433221100ffeeddccbbaa9988` |
| `occurrence_count` | integer     | Folded how-often for this fingerprint (quantity, not recency); must be `>= 0`.                                                 | `2`                                                                |
| `first_seen`       | timestamptz | Absolute UTC instant when this fingerprint first entered the cloud catalog.                                                    | `2026-12-01T09:00:00Z`                                             |
| `status`           | text        | Maintainer state aligned with host SQLite: `new`, `known`, or `in_progress`.                                                   | `known`                                                            |
| `remote_ref`       | text        | Optional non-PII fingerprint→GitHub mapping: **issue number as a decimal string** (no `#`, no URL). Empty/null means unmapped. | `135`                                                              |
| `updated_at`       | timestamptz | Absolute UTC instant of the last catalog update (status, count fold, etc.; defaults to `now()` on insert).                     | `2026-12-05T14:22:00Z`                                             |

**Constraints:** primary key on `fingerprint`; `occurrence_count >= 0`; `status` in `new` / `known` / `in_progress`.

**Indexes:** primary key on `fingerprint` is enough for current catalog lookups.

## GitHub issue gate (server secrets)

Fingerprint → GitHub **Bug** mapping (Feature **#138**) uses catalog `remote_ref` — no extra mapping table. Unmapped fingerprints open exactly one Bug issue (`createIssue.ts`); mapped fingerprints get a comment update only (`updateIssue.ts`) — never a second ticket.

Feature-request → GitHub **Feature** mapping (Feature **#143** / Tasks **#178**, **#180**) uses receipt `remote_ref` on `report_intake_events` (`createFeatureIssue.ts`). New issues use type **Feature**, assignee **AK2083**, label **`user request`**, a blank-style title/description body, and soft-add to **JudoSphere Planning** with Status **Todo** (board backlog column; other Planning fields stay empty). Idempotent re-sends comment on the same Feature issue; crash fingerprint catalog rows are not created.

A separate burst gate (`issueCreateRateGate.ts`) limits **issue creation** only; comment updates are not counted toward that budget. Fingerprint and create gates persist timestamps in `report_intake_rate_limit_buckets` (service role only) so cold starts do not reset limits.

**Server-only Edge Function env (never ship in the desktop app or anon key path):**

| Env                   | Purpose                                                                                                                                                                                             |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `REPORT_INTAKE_STAGE` | Intake stage: `develop` \| `test` \| `production`. Missing/invalid → **`develop`**. Only `test` and `production` create/update GitHub issues; `develop` soft-skips even when `GITHUB_TOKEN` is set. |
| `GITHUB_TOKEN`        | Bot / PAT / App installation token for the GitHub REST API                                                                                                                                          |
| `GITHUB_REPOSITORY`   | Target `owner/repo`. **Same env name on every stage** — set the value per Edge deployment (e.g. `AK2083/JudoSphere-test` on test, `AK2083/JudoSphere` on production).                               |
| `GITHUB_API_BASE_URL` | Optional override (tests / GHES); default `https://api.github.com`                                                                                                                                  |

**Stage → GitHub behavior:**

| Stage        | Typical `GITHUB_REPOSITORY` value | GitHub create/update | Labels on new issues                                     |
| ------------ | --------------------------------- | -------------------- | -------------------------------------------------------- |
| `develop`    | (ignored)                         | Soft-skip (no API)   | —                                                        |
| `test`       | e.g. `AK2083/JudoSphere-test`     | Enabled              | Bugs: `env:test`. Features: `user request` + `env:test`. |
| `production` | e.g. `AK2083/JudoSphere`          | Enabled              | Bugs: none. Features: `user request` only.               |

On each Supabase project set `REPORT_INTAKE_STAGE` and point `GITHUB_REPOSITORY` at that stage’s GitHub repo. Local `supabase functions serve` defaults to soft-skip unless you export `REPORT_INTAKE_STAGE=test` (and a test `GITHUB_REPOSITORY`).

Module path: `supabase/functions/report-intake/githubClient.ts` (+ shared Vitest twins under `src/shared/lib/reportIntakeValidate/`). The hall host already rejects values that look like `ghp_` / `github_pat_` in local upload overrides; the GitHub token must never appear in Tauri or Vue bundles.

## Maintainer readability path

**Chosen path:** documented SQL **views** (not a desktop admin screen, not a Supabase dashboard product for hall staff).

Maintainers read parsed intake with the **service role** (SQL editor, `psql`, or any operator tooling that uses the server secret). Hall organizers never need these views to complete a send — uploads still go only through the Edge Function with the public anon key.

| View                              | Purpose                                                                                                                                 |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `report_intake_receipts_readable` | One row per accepted receipt with kind/feature fields, `event_remote_ref`, and joined catalog status / `catalog_remote_ref` (bugs only) |
| `report_intake_catalog_readable`  | One row per fingerprint with counts, status, `remote_ref`, and `last_received_at`                                                       |

Columns are ordinary typed fields (`text`, `integer`, `timestamptz`, …). You do **not** need to hand-decode opaque blobs to triage: `fingerprint`, `occurrence` / `occurrence_count`, `log_excerpt`, `user_notes`, `status`, and `remote_ref` appear as columns. `log_excerpt` is already the compact sanitized JSON string from the host (readable as text / JSON in the SQL client).

### Example queries (service role)

Recent receipts (newest first):

```sql
select
  received_at,
  intake_kind,
  fingerprint,
  occurrence,
  catalog_status,
  catalog_remote_ref,
  event_remote_ref,
  app_version,
  user_notes,
  log_excerpt
from public.report_intake_receipts_readable
order by received_at desc
limit 50;
```

Bug catalog with last cloud activity:

```sql
select
  fingerprint,
  status,
  occurrence_count,
  first_seen,
  last_received_at,
  remote_ref
from public.report_intake_catalog_readable
order by last_received_at desc nulls last
limit 50;
```

Receipts for one fingerprint:

```sql
select received_at, event_id, occurrence, user_notes, log_excerpt
from public.report_intake_receipts_readable
where fingerprint = '<sha256-hex>'
order by received_at desc;
```

**Access:** `anon` / `authenticated` have no grants on these views (same revoke model as the base tables). Only `service_role` may `SELECT`. Do not ship the service role key in the desktop app.

## Failure & retry visibility

**Chosen path:** Edge Function **logs** + stable HTTP **error** bodies + the receipt/catalog views above. No separate monitoring product and no hall-facing Supabase dashboard.

Persona: **Maintainer** / operator-side only. Organizers keep sending with the public anon key; they do not open Supabase to diagnose cloud failures.

### What the Edge Function exposes

Every rejected or failed request logs one JSON line on `console.error` with `scope: "report-intake"`, `level: "error"`, `error`, HTTP `status`, optional `field`, and `at` (UTC ISO). Read these in the Supabase Function logs (or your log drain) — not on the hall PC.

| HTTP | Typical `error`                         | Meaning                                                                     |
| ---- | --------------------------------------- | --------------------------------------------------------------------------- |
| 405  | `method_not_allowed`                    | Non-POST call                                                               |
| 400  | `invalid_json`, `invalid_*` field codes | Wire validation failed (see [upload contract](./report-upload-contract.md)) |
| 429  | `rate_limited`                          | Fingerprint upload rate gate; response may include `Retry-After` seconds    |
| 503  | `service_role_missing`                  | Server misconfigured (service role env missing)                             |
| 500  | `persist_failed`                        | Unexpected persist/database failure                                         |

Success is HTTP **200** with the host-cache JSON (`status`, optional `remote_ref`, …). An **idempotent replay** of the same `event_id` still returns success and does **not** insert a second receipt row.

GitHub create/update/severity soft-failures inside persist are also logged as JSON `console.error` lines (stable `error` codes such as missing token / create failed / rate gate). Intake can still succeed for the host when the GitHub side soft-skips — check Function logs if a fingerprint lacks `remote_ref` longer than expected.

### Pending locally vs accepted in cloud

| Signal                                                                           | Interpretation                                                                                |
| -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Host still has a local draft / pending queue item for `event_id`                 | Not yet accepted, or send never completed (offline, explicit send not pressed, network error) |
| No row in `report_intake_receipts_readable` for that `event_id`                  | Cloud never accepted this upload (validation/rate/persist failure or never POSTed)            |
| Row exists for `event_id`                                                        | Cloud accepted (first insert or idempotent replay) — treat as **accepted in cloud**           |
| Same `fingerprint` appears with rising `occurrence` / `catalog_occurrence_count` | Retries or repeated local sightings folded as designed                                        |

Check acceptance by draft id (service role):

```sql
select event_id, received_at, fingerprint, catalog_status, catalog_remote_ref, event_remote_ref
from public.report_intake_receipts_readable
where event_id = '<draft-uuid>';
-- 0 rows → not accepted in cloud; 1 row → accepted (idempotent retries stay one row)
```

Hall staff do **not** need this query to send; it is maintainer triage only.

## Operator access boundaries & stored data

Persona: **Maintainer**. This section closes Feature **#139** privacy/access criteria: what cloud intake stores, who may see it, and what stays off the hall desktop.

Organizers do not need a Supabase dashboard or GitHub account to complete a send. The hall host only POSTs the [upload contract](./report-upload-contract.md) with the public **anon** key. Maintainer triage (SQL views, Function logs, GitHub issues) is **operator-side only**.

### What is stored

| Surface                                                                      | Stored fields (privacy-minimized)                                                                                                                                                                    | Not stored                                                                     |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Receipt (`report_intake_events` / `report_intake_receipts_readable`)         | `event_id`, `fingerprint`, `occurrence`, `contract_version`, **sanitized** `log_excerpt`, `app_version`, optional `user_notes`, `received_at` (+ joined catalog `status` / `remote_ref` on the view) | Raw unsanitized logs; organizer identity; email; phone; passwords; auth tokens |
| Catalog (`report_fingerprint_aggregates` / `report_intake_catalog_readable`) | `fingerprint`, `occurrence_count`, `first_seen`, `status`, optional `remote_ref` (GitHub issue number string), `updated_at` (+ `last_received_at` on the view)                                       | Full upload body; PII; GitHub tokens; URLs as secrets                          |

`log_excerpt` is sanitized on the host before upload **and re-scrubbed** in the Edge Function before persist/GitHub. The cloud does **not** keep a parallel raw blob. `user_notes` is optional free text from the hall (length-capped); labeled PII is redacted before GitHub, but residual organizer text may remain — treat GitHub issues as potentially sensitive and prefer a private intake repository.

### Who can see it

| Actor                        | Can see / do                                                                                                      | Cannot                                                                                       |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| **Maintainer / operator**    | Service-role SQL on readable views; Edge Function logs; GitHub issues/comments created by the gate (`remote_ref`) | —                                                                                            |
| **Hall staff / organizer**   | Local drafts on the hall PC; HTTP success/error from the gated send (anon key only)                               | Supabase tables/views, service role, Function log drains, GitHub bot token, shipped admin UI |
| **`anon` / `authenticated`** | Call the Edge Function with the public anon key                                                                   | Direct Data API `SELECT`/`INSERT` on intake tables or readable views (grants revoked)        |

Do **not** expose maintainer Supabase or GitHub access in the desktop app UI, preferences, or any shipped secret. Never embed `SUPABASE_SERVICE_ROLE_KEY`, `GITHUB_TOKEN`, or GitHub PATs in Tauri/Vue bundles.

### Operator responsibility (no automatic compliance claim)

Technical minimization (column set, host sanitization, revoked anon grants, operator-only secrets) is **not** the same as legal compliance. This documentation does **not** claim the product is “GDPR compliant”, “DSGVO-sicher”, certified, or automatically lawful for every deployment. **Operators remain responsible** for lawful processing, retention, and access control under the laws that apply to their installation.

## Privacy minimization

- Columns match the upload contract only: fingerprint, occurrence, sanitized log excerpt, app version, optional free-text notes (see **Operator access boundaries & stored data** above).
- The host must sanitize `log_excerpt` before upload; Edge re-scrubs with the same catalog before persist and GitHub drafts. The cloud does not store a parallel unsanitized blob.
- No organizer identity, email, phone, passwords, or unsanitized log blobs.
- `user_notes` may contain organizer-written text; treat as potentially sensitive in reviews and retention decisions.

## Storage for larger attachments — deferred

**Decision:** Supabase Storage for large report attachments is **deferred**.

**Rationale:**

- The current contract is a compact, already-sanitized JSON log excerpt plus small optional notes — not multi-megabyte attachments.
- Edge Function fold/persist (#136) and GitHub gating can land on the two tables above without a Storage bucket.
- Adding Storage now would mean buckets, object policies, and another secret surface before intake is productive; that is out of scope while the schema is still pre-production and intentionally kept as a single squashed migration.

**Revisit when:** the wire contract gains an attachment field, or maintainers need objects larger than what fits safely in `log_excerpt`. Then add Storage in a dedicated migration (only after the base schema is on a real remote, or still squash if still pre-production).

## Operator checks

After `supabase db reset` (or applying the migration on a remote):

1. Tables `report_intake_events` and `report_fingerprint_aggregates` exist with the columns above.
2. Views `report_intake_receipts_readable` and `report_intake_catalog_readable` exist; service-role `SELECT` works; `anon` cannot select them.
3. RLS is enabled; `anon` cannot insert via the Data API.
4. Service-role SQL / Edge Function path can insert. Direct `anon` / `authenticated` Data API writes stay revoked — only the Edge Function’s `SUPABASE_SERVICE_ROLE_KEY` path writes receipts and folds aggregates (`event_id` idempotent).
5. Automated fixtures for validate / fold / reject live in `src/shared/lib/reportIntakeValidate/reportIntakeApiFixtures.ts` (Vitest). Deno is not required locally; boundary markers assert the Edge entry + persist twins stay aligned.
6. No Storage bucket is required for intake today.
