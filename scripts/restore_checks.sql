-- Counts that prove a restore landed. Run against the restored database only.
-- Expected on 2026-12-12: profiles 10, registry 583, version 35, sessions 259, users 10.
select 'profiles=' || count(*) from campus_profiles
union all select 'registry=' || count(*) from campus_student_registry
union all select 'version=' || version from campus_schedule where id = 'current'
union all select 'sessions=' || jsonb_array_length(data -> 'sessions') from campus_schedule where id = 'current'
union all select 'users=' || count(*) from auth.users;
