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

## Wire JSON (snake_case)

Posted to the Edge Function body:

| Field               | Type   | Required | Notes                                                 |
| ------------------- | ------ | -------- | ----------------------------------------------------- |
| `contract_version`  | number | yes      | Currently `1`                                         |
| `event_id`          | string | yes      | Idempotent key = local feedback draft id              |
| `fingerprint`       | string | yes      | Stable host fingerprint (no PII)                      |
| `occurrence`        | number | yes      | `>= 1`; from local fingerprint gate when present      |
| `sanitized_excerpt` | string | yes      | Already-sanitized JSON extract (or `{}`)              |
| `app_version`       | string | yes      | Host SemVer (`CARGO_PKG_VERSION` / package alignment) |
| `user_notes`        | string | no       | Omitted when blank                                    |

Example:

```json
{
  "contract_version": 1,
  "event_id": "draft-1",
  "fingerprint": "fp-a",
  "occurrence": 2,
  "sanitized_excerpt": "{\"lines\":[\"boom\"]}",
  "app_version": "0.0.0",
  "user_notes": "mat 2 crashed after weigh-in"
}
```

## Host bridge (camelCase)

Tauri commands / `@shared/api` use camelCase: `contractVersion`, `eventId`, `sanitizedExcerpt`, `appVersion`, `userNotes`.

- `prepare_report_upload_payload` / `prepareReportUploadPayload(draftId)` — one draft → payload or `null`
- `prepare_report_upload_payloads` / `prepareReportUploadPayloads()` — pending + ready queue → payloads
- `serialize_report_upload_payload` / `serializeReportUploadPayload(payload)` — host payload → wire JSON
- `send_report_upload_payload_cmd` / `sendReportUploadPayload(payload, options)` — **explicit** gated upload

### Gated send

- Requires `explicitSend: true` (no silent live shipping).
- Skips with `offline` when connectivity probe fails or `forceOffline: true`.
- POSTs wire JSON to `{JUDOSPHERE_SUPABASE_URL}/functions/v1/report-intake` with **anon** key headers only (`Authorization: Bearer` + `apikey`).
- Optional local overrides: `supabaseUrl` + `anonKey` (still rejected if they look like `service_role` / `ghp_` / `github_pat_`).

Local stub: `supabase/functions/report-intake`.

## Idempotency

Retries must reuse the same `event_id` (draft id) and `fingerprint` so the server can fold duplicates instead of creating spam rows/issues. The host may POST the same prepared payload again safely.
