-- Maintainer-owned Supabase intake schema for crash/feedback reports (Feature #135).
-- Aligns with docs/report-upload-contract.md: privacy-minimized wire fields only (no organizer identity,
-- no unsanitized logs). Host SQLite remains the offline source of truth; this is cloud intake only.
--
-- Pre-production: this intake is NOT live on a shared cloud project yet. Edit and squash this single
-- migration instead of adding new timestamped scripts for every local schema tweak. Only start a
-- second migration after the schema has been applied to a real (non-throwaway) remote database.
--
-- Write front door: Edge Function validates the wire payload, then writes with the server service role.
-- Desktop may hold only the public anon key. Organizer Supabase Auth is not required for intake.
-- Storage for large attachments is deferred — see docs/report-intake-schema.md (compact wire contract only).

create table public.report_intake_events (
  -- UUID PK for consistency with other cloud rows; gen_random_uuid() (v4) on PG17.
  -- Edge Function may later supply a UUIDv7 instead when inserting.
  id uuid primary key default gen_random_uuid(),
  -- Idempotent upload key = local feedback draft id (host uses crypto.randomUUID()).
  event_id uuid not null,
  -- Intake kind on the shared upload pipe (bug fold vs feature-request Feature issues).
  intake_kind text not null default 'bug'
    check (intake_kind in ('bug', 'feature_request')),
  fingerprint text not null,
  occurrence integer not null check (occurrence >= 1),
  contract_version integer not null check (contract_version >= 1),
  -- Compact log excerpt; host must sanitize before upload (contract guarantee, not a second raw field).
  -- Feature requests store '{}' (no crash excerpt).
  log_excerpt text not null default '{}',
  app_version text not null,
  user_notes text,
  -- Feature-request wire fields (null for bug receipts): title + description only.
  title text,
  description text,
  -- Per-receipt GitHub mapping for feature requests (bugs keep remote_ref on the fingerprint catalog).
  remote_ref text,
  received_at timestamptz not null default now(),
  constraint report_intake_events_event_id_key unique (event_id)
);

create index report_intake_events_fingerprint_idx
  on public.report_intake_events (fingerprint);

create index report_intake_events_received_at_idx
  on public.report_intake_events (received_at desc);

create table public.report_fingerprint_aggregates (
  fingerprint text primary key,
  occurrence_count integer not null default 0 check (occurrence_count >= 0),
  -- Catalog birth only; latest intake time comes from max(report_intake_events.received_at).
  first_seen timestamptz not null default now(),
  status text not null default 'new'
    check (status in ('new', 'known', 'in_progress')),
  -- Optional remote catalog ref (e.g. GitHub issue number) for later host sync — not PII.
  remote_ref text,
  updated_at timestamptz not null default now()
);

alter table public.report_intake_events enable row level security;
alter table public.report_fingerprint_aggregates enable row level security;
alter table public.report_intake_events force row level security;
alter table public.report_fingerprint_aggregates force row level security;

-- No CREATE POLICY for anon/authenticated: with RLS on and no allow-policies, those roles
-- cannot read or write rows even if table privileges remain. Revoke privileges anyway so
-- PostgREST returns permission-denied instead of empty results / silent no-ops.

revoke all on table public.report_intake_events from anon, authenticated;
revoke all on table public.report_fingerprint_aggregates from anon, authenticated;
revoke all on table public.report_intake_events from public;
revoke all on table public.report_fingerprint_aggregates from public;

-- Edge Function rate gates (per-fingerprint + global GitHub create burst) persist across cold starts.
create table public.report_intake_rate_limit_buckets (
  bucket_key text primary key,
  hit_timestamps_ms bigint[] not null default '{}',
  updated_at timestamptz not null default now()
);

alter table public.report_intake_rate_limit_buckets enable row level security;
alter table public.report_intake_rate_limit_buckets force row level security;

revoke all on table public.report_intake_rate_limit_buckets from anon, authenticated;
revoke all on table public.report_intake_rate_limit_buckets from public;
grant select, insert, update, delete on table public.report_intake_rate_limit_buckets to service_role;

comment on table public.report_intake_rate_limit_buckets is
  'Sliding-window rate limit state for report-intake Edge Function (service role only).';

-- Server-side Edge Function path (service role bypasses RLS; keep explicit table grants).
grant select, insert, update, delete on table public.report_intake_events to service_role;
grant select, insert, update, delete on table public.report_fingerprint_aggregates to service_role;

comment on table public.report_intake_events is
  'Receipt log: one row per accepted upload (bug or feature_request). Bugs link to the fingerprint catalog; feature requests keep GitHub remote_ref on the receipt. Direct anon/authenticated Data API access revoked; writes via Edge Function + service role.';

comment on table public.report_fingerprint_aggregates is
  'Bug catalog: one folded row per fingerprint (status, counts, optional remote_ref for host sync). Excerpts live on report_intake_events. Direct anon/authenticated Data API access revoked; writes via Edge Function + service role.';

-- Maintainer readability (Feature #139 / Task #170): typed views so operators can triage
-- without hand-decoding JSON blobs. security_invoker keeps underlying table RLS in force;
-- only service_role may SELECT these views (anon/authenticated revoked).
create or replace view public.report_intake_receipts_readable
with (security_invoker = true) as
select
  e.id,
  e.event_id,
  e.intake_kind,
  e.fingerprint,
  e.occurrence,
  e.contract_version,
  e.log_excerpt,
  e.app_version,
  e.user_notes,
  e.title,
  e.description,
  e.remote_ref as event_remote_ref,
  e.received_at,
  a.status as catalog_status,
  a.remote_ref as catalog_remote_ref,
  a.occurrence_count as catalog_occurrence_count,
  a.first_seen as catalog_first_seen
from public.report_intake_events e
left join public.report_fingerprint_aggregates a
  on a.fingerprint = e.fingerprint
  and e.intake_kind = 'bug';

create or replace view public.report_intake_catalog_readable
with (security_invoker = true) as
select
  a.fingerprint,
  a.occurrence_count,
  a.first_seen,
  a.status,
  a.remote_ref,
  a.updated_at,
  (
    select max(e.received_at)
    from public.report_intake_events e
    where e.fingerprint = a.fingerprint
  ) as last_received_at
from public.report_fingerprint_aggregates a;

comment on view public.report_intake_receipts_readable is
  'Maintainer triage: one row per accepted receipt with catalog status/remote_ref joined. Query with service role; order by received_at desc.';

comment on view public.report_intake_catalog_readable is
  'Maintainer triage: one row per fingerprint with last_received_at from receipts. Query with service role.';

revoke all on table public.report_intake_receipts_readable from anon, authenticated;
revoke all on table public.report_intake_catalog_readable from anon, authenticated;
revoke all on table public.report_intake_receipts_readable from public;
revoke all on table public.report_intake_catalog_readable from public;
grant select on table public.report_intake_receipts_readable to service_role;
grant select on table public.report_intake_catalog_readable to service_role;
