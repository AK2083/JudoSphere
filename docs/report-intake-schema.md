# Report intake schema (Supabase)

Maintainer-facing description of the cloud intake tables for crash/feedback reports (Feature **#135**). Local SQLite on the hall host remains the offline source of truth; this schema is only for optional online intake.

Persona: cross-cutting maintainer/ops — not a competition-day organizer UI.

## Write model

1. The desktop host POSTs the [report upload contract](./report-upload-contract.md) to the Edge Function `/functions/v1/report-intake` using the project **anon** key only.
2. The Edge Function validates the payload.
3. Persists with the **service role** (server secret). The service role bypasses RLS; table grants are explicit for that role.
4. Direct Data API access for `anon` / `authenticated` is **revoked**. Organizer Supabase Auth is **not** required.

While pre-production, schema + RLS live in one squashed migration: `supabase/migrations/*_report_intake_schema.sql`. Edit that file in place instead of stacking new scripts until a real remote has applied it.

## Tables

### `report_intake_events`

One row per accepted upload, keyed by idempotent `event_id` (local feedback draft id).

| Column              | Type        | Notes                                                   |
| ------------------- | ----------- | ------------------------------------------------------- |
| `id`                | bigint      | Identity primary key                                    |
| `event_id`          | text        | Unique; retries reuse the same value                    |
| `fingerprint`       | text        | Stable host fingerprint (no PII)                        |
| `occurrence`        | integer     | `>= 1` from the local gate                              |
| `contract_version`  | integer     | Wire contract version (`>= 1`)                          |
| `sanitized_excerpt` | text        | Already-sanitized JSON extract (or `{}`)                |
| `app_version`       | text        | Host SemVer                                             |
| `user_notes`        | text        | Optional; omitted when blank on the wire                |
| `wire_payload`      | jsonb       | Validated raw wire JSON (same privacy-minimized fields) |
| `received_at`       | timestamptz | Server receive time                                     |

Indexes: `fingerprint`, `received_at` (desc).

### `report_fingerprint_aggregates`

Folded catalog per fingerprint for later known-status sync back to the host.

| Column             | Type        | Notes                                            |
| ------------------ | ----------- | ------------------------------------------------ |
| `fingerprint`      | text        | Primary key                                      |
| `occurrence_count` | integer     | Folded count (`>= 0`)                            |
| `first_seen`       | timestamptz | First intake sighting                            |
| `last_seen`        | timestamptz | Most recent intake sighting                      |
| `status`           | text        | `new` \| `known` \| `in_progress` (host-aligned) |
| `remote_ref`       | text        | Optional GitHub issue / remote id — not PII      |
| `updated_at`       | timestamptz | Last aggregate update                            |

## Privacy minimization

- Columns match the upload contract only: fingerprint, occurrence, sanitized excerpt, app version, optional free-text notes.
- No organizer identity, email, phone, passwords, or unsanitized log blobs.
- `user_notes` may contain operator-written text; treat as potentially sensitive in reviews and retention decisions. This doc does **not** claim automatic GDPR compliance — operators remain responsible for lawful processing.

## Storage for larger attachments — deferred

**Decision:** Supabase Storage for large report attachments is **deferred**.

**Rationale:**

- The current contract is a compact, already-sanitized JSON excerpt plus small optional notes — not multi-megabyte attachments.
- Edge Function fold/persist (#136) and GitHub gating can land on the two tables above without a Storage bucket.
- Adding Storage now would mean buckets, object policies, and another secret surface before intake is productive; that is out of scope while the schema is still pre-production and intentionally kept as a single squashed migration.

**Revisit when:** the wire contract gains an attachment field, or maintainers need objects larger than what fits safely in `sanitized_excerpt` / `wire_payload`. Then add Storage in a dedicated migration (only after the base schema is on a real remote, or still squash if still pre-production).

## Operator checks

After `supabase db reset` (or applying the migration on a remote):

1. Tables `report_intake_events` and `report_fingerprint_aggregates` exist with the columns above.
2. RLS is enabled; `anon` cannot insert via the Data API.
3. Service-role SQL / Edge Function path can insert (later Feature work).
4. No Storage bucket is required for intake today.
