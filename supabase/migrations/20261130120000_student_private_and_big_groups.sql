-- Sensitive student data (national ID). Not reachable by anon or authenticated roles;
-- only the campus-api edge function (service role) reads it, and only for the system admin.
create table if not exists public.campus_student_private (
  user_id uuid primary key references auth.users(id) on delete cascade,
  national_id text not null unique check (national_id ~ '^\d{14}$'),
  student_code text,
  created_at timestamptz not null default now()
);
alter table public.campus_student_private enable row level security;
revoke all on table public.campus_student_private from anon, authenticated;
grant all on table public.campus_student_private to service_role;

-- AI year 2: sections 1-5 = big group 1, 6-10 = big group 2, 11-15 = big group 3.
update public.campus_schedule
set data = jsonb_set(data, '{groups}', (
  select jsonb_agg(
    case when g->>'departmentId' = 'ai' and (g->>'year')::int = 2 and g->>'id' like 'ai-y2-g%'
      then g || jsonb_build_object(
        'bigGroup', ((g->>'section')::int - 1) / 5 + 1,
        'label', 'الفرقة الثانية · المجموعة الكبيرة ' || (((g->>'section')::int - 1) / 5 + 1) || ' · سكشن ' || (g->>'section'))
      else g end order by ord)
  from jsonb_array_elements(data->'groups') with ordinality as t(g, ord)
)), version = version + 1, updated_at = now()
where id = 'current';
