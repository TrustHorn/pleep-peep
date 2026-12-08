-- Run once in Supabase SQL Editor (or with `supabase db push`).
-- Stores each account's app state separately and protects it with RLS.

-- На новом проекте таблицы profiles ещё нет: создаём её до alter/insert ниже.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  email text not null default '',
  language text not null default 'ru',
  avatar_url text,
  created_at timestamptz not null default now()
);

create table if not exists public.user_data (
  user_id uuid not null references auth.users(id) on delete cascade,
  key text not null,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);

alter table public.user_data enable row level security;
drop policy if exists "Users can read their own app data" on public.user_data;
create policy "Users can read their own app data" on public.user_data
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "Users can create their own app data" on public.user_data;
create policy "Users can create their own app data" on public.user_data
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "Users can update their own app data" on public.user_data;
create policy "Users can update their own app data" on public.user_data
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "Users can delete their own app data" on public.user_data;
create policy "Users can delete their own app data" on public.user_data
  for delete to authenticated using ((select auth.uid()) = user_id);

alter table public.profiles add column if not exists avatar_url text;
alter table public.profiles enable row level security;
drop policy if exists "Users can read their own profile" on public.profiles;
create policy "Users can read their own profile" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);
drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile" on public.profiles
  for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
drop policy if exists "Users can create their own profile" on public.profiles;
create policy "Users can create their own profile" on public.profiles
  for insert to authenticated with check ((select auth.uid()) = id);

insert into public.profiles (id, display_name, email, language)
select
  users.id,
  coalesce(nullif(trim(users.raw_user_meta_data ->> 'display_name'), ''), split_part(users.email, '@', 1)),
  users.email,
  'ru'
from auth.users as users
on conflict (id) do nothing;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-avatars', 'profile-avatars', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Avatar images are publicly readable" on storage.objects;
create policy "Avatar images are publicly readable" on storage.objects
  for select using (bucket_id = 'profile-avatars');
drop policy if exists "Users can upload their own avatar" on storage.objects;
create policy "Users can upload their own avatar" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'profile-avatars' and (storage.foldername(name))[1] = (select auth.uid())::text
  );
drop policy if exists "Users can update their own avatar" on storage.objects;
create policy "Users can update their own avatar" on storage.objects
  for update to authenticated using (
    bucket_id = 'profile-avatars' and (storage.foldername(name))[1] = (select auth.uid())::text
  ) with check (
    bucket_id = 'profile-avatars' and (storage.foldername(name))[1] = (select auth.uid())::text
  );
drop policy if exists "Users can delete their own avatar" on storage.objects;
create policy "Users can delete their own avatar" on storage.objects
  for delete to authenticated using (
    bucket_id = 'profile-avatars' and (storage.foldername(name))[1] = (select auth.uid())::text
  );
