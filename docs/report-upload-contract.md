# Report upload contract (host → Edge Function)

Stable client↔server payload for crash/feedback intake (Milestone **Report intake – Supabase Functions & GitHub**). The tournament-director host prepares this shape from local SQLite feedback drafts; upload is a later, explicit step.

## Auth & secrets

- Hall hosts must **not** sign in to Supabase Auth / the dashboard to send reports.
- The desktop app may hold only the project **anon** (public) key for a later Edge Function call.
- **Never** embed the Supabase **service role** key or a GitHub token in the app or in this payload.

## Cloud write front door

- Hosts POST this contract to the **Edge Function** (`/functions/v1/report-intake`) with the **anon** key only.
- The Edge Function validates the payload, then writes intake tables with the **service role** (server secret only).
- Direct Data API / PostgREST access with `anon` or `authenticated` is **revoked** on `report_intake_events` and `report_fingerprint_aggregates` (RLS enabled, no allow-policies for those roles).
- Organizer Supabase Auth is **not** required for report intake — there is no `auth.uid()` gate on these tables.
- Migration (single file while pre-production): `supabase/migrations/*_report_intake_schema.sql` (tables + RLS/grants together).
- Operator schema reference (tables, privacy, Storage deferral): [report-intake-schema.md](./report-intake-schema.md).
- Operator access boundaries (what is stored, who can see it, no hall Supabase/GitHub requirement): [report-intake-schema.md § Operator access boundaries](./report-intake-schema.md#operator-access-boundaries--stored-data).

## Wire JSON (snake_case)

Posted to the Edge Function body:

| Field              | Type   | Required | Notes                                                                                                                                                                                                        |
| ------------------ | ------ | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `contract_version` | number | yes      | Currently `1`                                                                                                                                                                                                |
| `event_id`         | string | yes      | UUID string = local feedback draft id (`crypto.randomUUID()` on host)                                                                                                                                        |
| `fingerprint`      | string | yes      | Stable host SHA-256 hex digest (no PII)                                                                                                                                                                      |
| `occurrence`       | number | yes      | `>= 1`; from local fingerprint gate when present                                                                                                                                                             |
| `log_excerpt`      | string | yes      | Compact JSON log extract; host must sanitize before send (or `{}`)                                                                                                                                           |
| `app_version`      | string | yes      | Host SemVer (`CARGO_PKG_VERSION` / package alignment)                                                                                                                                                        |
| `user_notes`       | string | no       | Omitted when blank                                                                                                                                                                                           |
| `report_kind`      | string | no       | `crash` \| `error` \| `feedback`. When omitted, the GitHub gate infers from `log_excerpt` (crash signals → High, recovered errors → Medium, empty/`{}` → Low). Occurrence count does **not** raise severity. |

Example:

```json
{
  "contract_version": 1,
  "event_id": "550e8400-e29b-41d4-a716-446655440000",
  "fingerprint": "a3f1c8e29b4d7a6e5f0c1d2e3b4a59687766554433221100ffeeddccbbaa9988",
  "occurrence": 2,
  "log_excerpt": "{\"lines\":[\"boom\"]}",
  "app_version": "0.0.0",
  "user_notes": "mat 2 crashed after weigh-in"
}
```

## Host bridge (camelCase)

Tauri commands / `@shared/api` use camelCase: `contractVersion`, `eventId`, `logExcerpt`, `appVersion`, `userNotes`.

- `prepare_report_upload_payload` / `prepareReportUploadPayload(draftId)` — one draft → payload or `null`
- `prepare_report_upload_payloads` / `prepareReportUploadPayloads()` — pending + ready queue → payloads
- `serialize_report_upload_payload` / `serializeReportUploadPayload(payload)` — host payload → wire JSON
- `send_report_upload_payload_cmd` / `sendReportUploadPayload(payload, options)` — **explicit** gated upload

### Gated send

- Requires `explicitSend: true` (no silent live shipping).
- Skips with `offline` when connectivity probe fails or `forceOffline: true`.
- POSTs wire JSON to `{JUDOSPHERE_SUPABASE_URL}/functions/v1/report-intake` with **anon** key headers only (`Authorization: Bearer` + `apikey`).
- Optional local overrides: `supabaseUrl` + `anonKey` (still rejected if they look like `service_role` / `ghp_` / `github_pat_`).
- The host never holds a GitHub token. Issue create/update (Feature #138) runs only inside the Edge Function with server env `GITHUB_TOKEN` + `GITHUB_REPOSITORY`.
- Issue **creation** is burst-gated server-side (separate from the upload fingerprint rate gate); comment updates on mapped issues are not counted toward that create budget.

Local stub: `supabase/functions/report-intake`.

## Idempotency

Retries must reuse the same `event_id` (draft UUID) and `fingerprint` so the server can fold duplicates instead of creating spam rows/issues. The host may POST the same prepared payload again safely. Cloud intake stores `event_id` as Postgres `uuid`.

## Failure & retry visibility (maintainer)

Operator diagnosis of failed uploads / Function errors (HTTP error bodies, Function `console.error` JSON with `scope: "report-intake"`, and “pending locally vs accepted in cloud” via `event_id` on the readable views) is documented in [report-intake-schema.md](./report-intake-schema.md#failure--retry-visibility). Hall hosts do not need a Supabase dashboard to send.
