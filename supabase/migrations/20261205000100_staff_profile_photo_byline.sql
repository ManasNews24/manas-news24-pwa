-- Publicly readable staff profile photo URL for originator bylines.
-- Profile photo uploads remain owned by the authenticated staff member.
alter table public.user_profiles
  add column if not exists profile_photo_url text;

update public.user_profiles p
set profile_photo_url = nullif(u.raw_user_meta_data->>'profile_photo_url','')
from auth.users u
where u.id = p.id
  and coalesce(p.profile_photo_url,'') = ''
  and nullif(u.raw_user_meta_data->>'profile_photo_url','') is not null;

create or replace function private.guard_profile_photo_self_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if auth.uid() = old.id
     and private.current_user_role() <> 'admin'
     and (to_jsonb(new) - 'profile_photo_url') is distinct from (to_jsonb(old) - 'profile_photo_url') then
    raise exception 'Only your own profile photo can be changed here';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_profile_photo_self_update on public.user_profiles;
create trigger guard_profile_photo_self_update
before update on public.user_profiles
for each row execute function private.guard_profile_photo_self_update();

drop policy if exists "users update own profile photo" on public.user_profiles;
create policy "users update own profile photo"
on public.user_profiles
for update
to authenticated
using (id = (select auth.uid()))
with check (id = (select auth.uid()));
