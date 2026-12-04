-- pleep-peep: хранение данных пользователей в Supabase.
-- Применить: SQL Editor в Supabase Dashboard или `supabase db push`.
-- Скрипт идемпотентен: его можно запускать повторно.

-- 1. Данные рабочего пространства пользователя (проекты, конкуренты, календарь,
--    заметки, хештеги, черновики студии, настройки и т.д.): ключ -> JSON.
create table if not exists public.user_data (
  user_id    uuid        not null references auth.users (id) on delete cascade,
  key        text        not null check (char_length(key) between 1 and 200),
  value      jsonb       not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);

alter table public.user_data enable row level security;

drop policy if exists "user_data_select_own" on public.user_data;
drop policy if exists "user_data_insert_own" on public.user_data;
drop policy if exists "user_data_update_own" on public.user_data;
drop policy if exists "user_data_delete_own" on public.user_data;

create policy "user_data_select_own" on public.user_data
  for select to authenticated using (user_id = (select auth.uid()));
create policy "user_data_insert_own" on public.user_data
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "user_data_update_own" on public.user_data
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "user_data_delete_own" on public.user_data
  for delete to authenticated using (user_id = (select auth.uid()));

create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;

drop trigger if exists user_data_touch on public.user_data;
create trigger user_data_touch before update on public.user_data
  for each row execute function public.touch_updated_at();

-- 2. Администраторы (видят все обращения в поддержку).
create table if not exists public.app_admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);
alter table public.app_admins enable row level security;
drop policy if exists "app_admins_select_self" on public.app_admins;
create policy "app_admins_select_self" on public.app_admins
  for select to authenticated using (user_id = (select auth.uid()));
-- Вставлять в app_admins можно только через SQL Editor / service role.

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.app_admins where user_id = (select auth.uid()))
$$;

-- 3. Обращения в поддержку: пользователь видит свои, администратор — все.
create table if not exists public.support_tickets (
  id         text        primary key,
  author_id  uuid        not null references auth.users (id) on delete cascade,
  data       jsonb       not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.support_tickets enable row level security;

drop policy if exists "tickets_select" on public.support_tickets;
drop policy if exists "tickets_insert" on public.support_tickets;
drop policy if exists "tickets_update" on public.support_tickets;

create policy "tickets_select" on public.support_tickets
  for select to authenticated using (author_id = (select auth.uid()) or public.is_admin());
create policy "tickets_insert" on public.support_tickets
  for insert to authenticated with check (author_id = (select auth.uid()));
create policy "tickets_update" on public.support_tickets
  for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop trigger if exists support_tickets_touch on public.support_tickets;
create trigger support_tickets_touch before update on public.support_tickets
  for each row execute function public.touch_updated_at();

-- 4. Профиль: создаём недостающие строки в profiles (если схема таблицы
--    отличается от ожидаемой — пропускаем с уведомлением, остальное не ломается).
do $$
begin
  insert into public.profiles (id, display_name, email, language)
  select u.id,
         coalesce(u.raw_user_meta_data ->> 'display_name', split_part(u.email, '@', 1)),
         u.email, 'ru'
  from auth.users u
  where not exists (select 1 from public.profiles p where p.id = u.id);
exception when others then
  raise notice 'Пропущено заполнение profiles: %', sqlerrm;
end $$;
