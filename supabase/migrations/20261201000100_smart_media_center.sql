-- Manas News-24 Smart AI Media Center
-- Extends existing media_assets table and preserves existing records/storage.

alter table public.media_assets
  add column if not exists original_filename text not null default '',
  add column if not exists mime_type text not null default '',
  add column if not exists file_size_bytes bigint not null default 0,
  add column if not exists width integer,
  add column if not exists height integer,
  add column if not exists duration_seconds numeric(10,2),
  add column if not exists location text not null default '',
  add column if not exists category text not null default 'अन्य',
  add column if not exists tags text[] not null default '{}',
  add column if not exists credit text not null default '',
  add column if not exists rights_status text not null default 'permission_pending',
  add column if not exists status text not null default 'pending_review',
  add column if not exists duplicate_hash text,
  add column if not exists perceptual_hash text,
  add column if not exists article_id uuid references public.news_articles(id) on delete set null,
  add column if not exists ai_description text not null default '',
  add column if not exists ai_metadata jsonb not null default '{}'::jsonb,
  add column if not exists updated_at timestamptz not null default now();

alter table public.media_assets drop constraint if exists media_assets_rights_status_check;
alter table public.media_assets add constraint media_assets_rights_status_check
  check (rights_status in ('owned','licensed','permission_pending','public_domain','restricted'));
alter table public.media_assets drop constraint if exists media_assets_status_check;
alter table public.media_assets add constraint media_assets_status_check
  check (status in ('pending_review','approved','rejected','archived'));

create index if not exists media_assets_created_at_idx on public.media_assets(created_at desc);
create index if not exists media_assets_uploaded_by_idx on public.media_assets(uploaded_by);
create index if not exists media_assets_category_idx on public.media_assets(category);
create index if not exists media_assets_status_idx on public.media_assets(status);
create index if not exists media_assets_article_id_idx on public.media_assets(article_id);
create index if not exists media_assets_duplicate_hash_idx on public.media_assets(duplicate_hash) where duplicate_hash is not null;

drop policy if exists "users update own media or editors manage" on public.media_assets;
create policy "users update own media or editors manage"
on public.media_assets for update to authenticated
using (uploaded_by = (select auth.uid()) or (select private.current_user_role()) in ('editor','admin'))
with check (uploaded_by = (select auth.uid()) or (select private.current_user_role()) in ('editor','admin'));

drop policy if exists "news media authenticated list own folder" on storage.objects;
create policy "news media authenticated list own folder"
on storage.objects for select to authenticated
using (
  bucket_id = 'news-media'
  and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or (select private.current_user_role()) in ('editor','admin')
  )
);

update storage.buckets set allowed_mime_types = array[
  'image/jpeg','image/png','image/webp','video/mp4','video/webm',
  'audio/mpeg','audio/mp4','audio/wav','audio/webm','audio/ogg','application/pdf'
] where id = 'news-media';

create or replace function public.guard_media_asset_status()
returns trigger language plpgsql as $$
begin
  if new.status is distinct from old.status
     and coalesce((select private.current_user_role()), '') not in ('editor','admin') then
    raise exception 'केवल संपादक या प्रधान संपादक मीडिया की स्वीकृति स्थिति बदल सकते हैं।';
  end if;
  return new;
end;
$$;
drop trigger if exists media_assets_status_guard on public.media_assets;
create trigger media_assets_status_guard before update on public.media_assets
for each row execute function public.guard_media_asset_status();
