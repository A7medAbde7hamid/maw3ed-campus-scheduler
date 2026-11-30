-- Rate limiting buckets for public endpoints, audit log, and encrypted national IDs.
create table if not exists public.campus_rate_limit (
  id bigserial primary key,
  bucket text not null,
  created_at timestamptz not null default now()
);
create index if not exists campus_rate_limit_bucket_idx on public.campus_rate_limit (bucket, created_at);
alter table public.campus_rate_limit enable row level security;
revoke all on table public.campus_rate_limit from anon, authenticated;
grant all on table public.campus_rate_limit to service_role;
grant usage, select on sequence public.campus_rate_limit_id_seq to service_role;

create table if not exists public.campus_audit_log (
  id bigserial primary key,
  actor uuid,
  action text not null,
  target text,
  created_at timestamptz not null default now()
);
alter table public.campus_audit_log enable row level security;
revoke all on table public.campus_audit_log from anon, authenticated;
grant all on table public.campus_audit_log to service_role;
grant usage, select on sequence public.campus_audit_log_id_seq to service_role;

-- National ID: AES-GCM ciphertext (key lives in the function secret) plus an HMAC for uniqueness.
alter table public.campus_student_private drop column if exists national_id;
alter table public.campus_student_private add column if not exists national_id_enc text;
alter table public.campus_student_private add column if not exists national_id_hash text unique;
