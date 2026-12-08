-- Роли пользователей и общая поддержка (обращения видят автор и администраторы).
-- Применять после 202612040001_user_profiles_and_data.sql.
-- Первого администратора назначьте вручную:
--   update public.profiles set role = 'admin' where email = 'you@example.com';

-- 1. Роль в профиле ---------------------------------------------------------
alter table public.profiles add column if not exists role text not null default 'user';
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('user', 'admin'));

-- security definer: функция читает profiles в обход RLS, иначе политики зациклятся.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

-- Пользователь не может сам выдать себе роль: менять role может только администратор.
create or replace function public.protect_profile_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.role <> 'user' and not public.is_admin() and auth.uid() is not null then
      new.role := 'user';
    end if;
  elsif new.role is distinct from old.role and auth.uid() is not null and not public.is_admin() then
    raise exception 'Только администратор может менять роль';
  end if;
  return new;
end;
$$;
drop trigger if exists protect_profile_role on public.profiles;
create trigger protect_profile_role before insert or update on public.profiles
  for each row execute function public.protect_profile_role();

-- Администраторы видят все профили и могут менять роли.
drop policy if exists "Admins can read all profiles" on public.profiles;
create policy "Admins can read all profiles" on public.profiles
  for select to authenticated using ((select public.is_admin()));
drop policy if exists "Admins can update all profiles" on public.profiles;
create policy "Admins can update all profiles" on public.profiles
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

-- 2. Профиль создаётся автоматически при регистрации --------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name, email, language)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), split_part(new.email, '@', 1)),
    coalesce(new.email, ''),
    'ru'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- 3. Обращения в поддержку ---------------------------------------------------
create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  author_name text not null,
  author_email text not null default '',
  subject text not null check (char_length(subject) between 3 and 100),
  topic text not null,
  message text not null check (char_length(message) between 10 and 5000),
  status text not null default 'Открыто' check (status in ('Открыто', 'В работе', 'Решено')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists support_tickets_author_idx on public.support_tickets (author_id, created_at desc);

create table if not exists public.support_replies (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  author_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  author_name text not null,
  message text not null check (char_length(message) between 1 and 5000),
  created_at timestamptz not null default now()
);
create index if not exists support_replies_ticket_idx on public.support_replies (ticket_id, created_at);

alter table public.support_tickets enable row level security;
alter table public.support_replies enable row level security;

drop policy if exists "Authors and admins read tickets" on public.support_tickets;
create policy "Authors and admins read tickets" on public.support_tickets
  for select to authenticated using ((select auth.uid()) = author_id or (select public.is_admin()));
drop policy if exists "Users create own tickets" on public.support_tickets;
create policy "Users create own tickets" on public.support_tickets
  for insert to authenticated with check ((select auth.uid()) = author_id and status = 'Открыто');
drop policy if exists "Admins update tickets" on public.support_tickets;
create policy "Admins update tickets" on public.support_tickets
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists "Admins delete tickets" on public.support_tickets;
create policy "Admins delete tickets" on public.support_tickets
  for delete to authenticated using ((select public.is_admin()));

-- Ответы: администратор отвечает в любом обращении, автор — в своём.
drop policy if exists "Ticket participants read replies" on public.support_replies;
create policy "Ticket participants read replies" on public.support_replies
  for select to authenticated using (
    (select public.is_admin())
    or exists (select 1 from public.support_tickets t where t.id = ticket_id and t.author_id = (select auth.uid()))
  );
drop policy if exists "Ticket participants add replies" on public.support_replies;
create policy "Ticket participants add replies" on public.support_replies
  for insert to authenticated with check (
    (select auth.uid()) = author_id and (
      (select public.is_admin())
      or exists (select 1 from public.support_tickets t where t.id = ticket_id and t.author_id = (select auth.uid()))
    )
  );
