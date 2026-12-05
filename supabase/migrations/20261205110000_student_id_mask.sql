-- Prepared, NOT applied (brief PERF-01 and PERF-03).
--
-- 1. A masked national ID that can be shown in a list without decrypting
--    anything. Today the students list decrypts every stored ID just to display
--    four digits; after this column exists, the list can read the mask directly
--    and the real value is only ever produced by an audited reveal or export.
--    The edge function does not depend on this column: it falls back to "no mask"
--    until the backfill has run, so applying it is safe at any time.
--
-- 2. An index for the rate-limit cleanup, which now deletes by created_at on a
--    fixed ten-minute cadence instead of at random.

alter table public.campus_student_private
  add column if not exists national_id_last4 text;

create index if not exists campus_rate_limit_created_at_idx
  on public.campus_rate_limit (created_at);

-- Backfill is a separate, deliberate step: it needs the encryption key, which
-- lives only in the edge function's secrets. Run it from a one-off function call
-- (students-export already decrypts with that key) rather than in SQL, then the
-- list reads national_id_last4 and stops decrypting entirely.
