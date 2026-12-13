# Report upload contract (host → Edge Function)

Stable client↔server payload for crash/feedback **and** feature-request intake (Milestone **Report intake – Supabase Functions & GitHub**). The tournament-director host prepares this shape from local SQLite feedback drafts; upload is a later, explicit step. One pipe for both kinds — no second upload path, and no Supabase Auth / service-role / GitHub tokens in the app or payload.

## Auth & secrets

- Hall hosts must **not** sign in to Supabase Auth / the dashboard to send reports.
- The desktop app may hold only the project **anon** (public) key for a later Edge Function call.
- **Never** embed the Supabase **service role** key or a GitHub token in the app or in this payload.
- Wire fields contain only what the organizer typed (plus host-prepared sanitized excerpts for bugs). Do not add organizer identity, emails, phones, or other PII beyond typed notes/feature text.

## Cloud write front door

- Hosts POST this contract to the **Edge Function** (`/functions/v1/report-intake`) with the **anon** key only.
- The Edge Function validates the payload, then writes intake tables with the **service role** (server secret only).
- Direct Data API / PostgREST access with `anon` or `authenticated` is **revoked** on `report_intake_events` and `report_fingerprint_aggregates` (RLS enabled, no allow-policies for those roles).
- Organizer Supabase Auth is **not** required for report intake — there is no `auth.uid()` gate on these tables.
- Migration (single file while pre-production): `supabase/migrations/*_report_intake_schema.sql` (tables + RLS/grants together).
- Operator schema reference (tables, privacy, Storage deferral): [report-intake-schema.md](./report-intake-schema.md).
- Operator access boundaries (what is stored, who can see it, no hall Supabase/GitHub requirement): [report-intake-schema.md § Operator access boundaries](./report-intake-schema.md#operator-access-boundaries--stored-data).

## Wire JSON (snake_case)

Posted to the Edge Function body. Current host-stamped `contract_version` is **`2`**. Servers still accept `>= 1`. When `kind` is omitted, it defaults to **`bug`** (v1 payloads stay valid).

### Shared fields (all kinds)

| Field              | Type   | Required | Notes                                                                 |
| ------------------ | ------ | -------- | --------------------------------------------------------------------- |
| `contract_version` | number | yes      | Integer `>= 1`; hosts stamp `2`                                       |
| `event_id`         | string | yes      | UUID string = local feedback draft id (`crypto.randomUUID()` on host) |
| `app_version`      | string | yes      | Host SemVer (`CARGO_PKG_VERSION` / package alignment)                 |
| `kind`             | string | no\*     | `bug` \| `feature_request`. Omitted → `bug`.                          |
| `user_notes`       | string | no       | Omitted when blank; max **1000** characters (UI notes cap)            |

\*Required in spirit for new host payloads; omitted only for backward-compatible v1 bug uploads.

### `kind=bug` (default)

Fingerprint fold fields stay required. Optional `report_kind` still drives Bug severity (distinct from intake `kind`).

| Field         | Type   | Required | Notes                                                                                                                                                                                                        |
| ------------- | ------ | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `fingerprint` | string | yes      | Stable host SHA-256 hex digest (no PII)                                                                                                                                                                      |
| `occurrence`  | number | yes      | `>= 1`; from local fingerprint gate when present                                                                                                                                                             |
| `log_excerpt` | string | yes      | Compact JSON log extract; host must sanitize before send (or `{}`). Edge **re-scrubs** with the redact catalog before persist/GitHub. Max **524288** characters.                                             |
| `report_kind` | string | no       | `crash` \| `error` \| `feedback`. When omitted, the GitHub gate infers from `log_excerpt` (crash signals → High, recovered errors → Medium, empty/`{}` → Low). Occurrence count does **not** raise severity. |

Example (bug):

```json
{
  "contract_version": 2,
  "event_id": "550e8400-e29b-41d4-a716-446655440000",
  "kind": "bug",
  "fingerprint": "a3f1c8e29b4d7a6e5f0c1d2e3b4a59687766554433221100ffeeddccbbaa9988",
  "occurrence": 2,
  "log_excerpt": "{\"lines\":[\"boom\"]}",
  "app_version": "0.0.0",
  "user_notes": "mat 2 crashed after weigh-in",
  "report_kind": "crash"
}
```

### `kind=feature_request`

Fingerprint / occurrence / log excerpt are **optional** (usually omitted). Feature fields carry what the tournament director typed — nothing else.

| Field         | Type   | Required | Notes                                          |
| ------------- | ------ | -------- | ---------------------------------------------- |
| `title`       | string | yes      | Short title / summary; max **500** characters  |
| `description` | string | yes      | Free-text description; max **500** characters  |
| `fingerprint` | string | no       | If present, must be a valid 64-char hex digest |
| `occurrence`  | number | no       | If present, integer `>= 1`                     |
| `log_excerpt` | string | no       | If present, must be a string; same max as bug  |

`report_kind` is **not** allowed on feature-request payloads (reject as `invalid_report_kind`).

Example (feature request):

```json
{
  "contract_version": 2,
  "event_id": "550e8400-e29b-41d4-a716-446655440001",
  "kind": "feature_request",
  "app_version": "0.0.0",
  "title": "Weigh-in queue on LAN client",
  "description": "Desk staff leave the host PC to check the queue; need a read-only queue on registration-desk clients."
}
```

## Host bridge (camelCase)

Tauri commands / `@shared/api` use camelCase: `contractVersion`, `eventId`, `logExcerpt`, `appVersion`, `userNotes`, `reportKind`, `description`.

- `prepare_report_upload_payload` / `prepareReportUploadPayload(draftId)` — one draft → payload or `null`
- `prepare_report_upload_payloads` / `prepareReportUploadPayloads()` — pending + ready queue → payloads
- `serialize_report_upload_payload` / `serializeReportUploadPayload(payload)` — host payload → wire JSON
- `send_report_upload_payload_cmd` / `sendReportUploadPayload(payload, options)` — **explicit** gated upload

Shared pure helpers (Vitest / Deno alignment): `validateReportWireBody`, `serializeReportWirePayload`.

### Gated send

- Requires `explicitSend: true` (no silent live shipping).
- Skips with `offline` when connectivity probe fails or `forceOffline: true`.
- POSTs wire JSON to `{JUDOSPHERE_SUPABASE_URL}/functions/v1/report-intake` with **anon** key headers only (`Authorization: Bearer` + `apikey`).
- Optional local overrides: `supabaseUrl` + `anonKey` (still rejected if they look like `service_role` / `ghp_` / `github_pat_`).
- The host never holds a GitHub token. Issue create/update (Feature #138) runs only inside the Edge Function with server env `GITHUB_TOKEN` + `GITHUB_REPOSITORY` (value differs per stage deployment), gated by `REPORT_INTAKE_STAGE` (`develop` soft-skips; `test` / `production` create — see [report-intake-schema.md](./report-intake-schema.md#github-issue-gate-server-secrets)).
- Issue **creation** is burst-gated server-side (separate from the upload fingerprint rate gate); comment updates on mapped issues are not counted toward that create budget.
- **`kind=bug`:** fingerprint rate gate + catalog fold; GitHub issues use type **Bug** (severity field); `test` stage also labels **`env:test`**. Mapping lives on `report_fingerprint_aggregates.remote_ref`.
- **`kind=feature_request`:** no fingerprint rate gate / catalog fold; GitHub issues use type **Feature**, label **`user request`** (plus **`env:test`** on the test stage), blank-style body (not the Feature form template), assignee **AK2083**, Planning Status **Todo**. Mapping lives on `report_intake_events.remote_ref` keyed by `event_id`.

- GitHub issue bodies/comments include organizer **free text** after a second redact pass (labeled secrets, emails, phone/date shapes). Residual typed PII can still appear. Prefer a **private** intake repository and limited issue visibility.

Local stub: `supabase/functions/report-intake`.

## Local SQLite retention (operator)

- The Tauri host keeps offline `error_events` and `feedback_drafts` in the app SQLite file until they age out or are uploaded/discarded.
- On startup, rows older than **90 days** (`LOCAL_ERROR_DATA_RETENTION_DAYS` in `src-tauri/src/slices/error_report/retention.rs`) are purged: `error_events` by `occurred_at`, `feedback_drafts` by `updated_at`.
- This complements rolling **host log file** rotation (`src-tauri/src/slices/logging/config.rs`); it is not a substitute for minimizing typed PII in feedback notes.
- Purge counts are not shown in the hall UI; operators who need long-term crash history rely on successful uploads to the Edge intake tables.

## Idempotency

Retries must reuse the same `event_id` (draft UUID). For bugs, also reuse `fingerprint` so the server can fold duplicates instead of creating spam rows/issues. The host may POST the same prepared payload again safely. Cloud intake stores `event_id` as Postgres `uuid`.

## Failure & retry visibility (maintainer)

Operator diagnosis of failed uploads / Function errors (HTTP error bodies, Function `console.error` JSON with `scope: "report-intake"`, and “pending locally vs accepted in cloud” via `event_id` on the readable views) is documented in [report-intake-schema.md](./report-intake-schema.md#failure--retry-visibility). Hall hosts do not need a Supabase dashboard to send.
