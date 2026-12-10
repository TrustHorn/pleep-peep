-- Рабочие пространства команды, роли из ТЗ (п. 5.2), приглашения, общие данные,
-- согласование контента (п. 7.5) и журнал действий (п. 14).
-- Применять после 202612080001_roles_and_support.sql. Миграцию можно запускать повторно.
--
-- Права проверяются в базе: таблицы читают только участники пространства, а
-- изменения ролей, приглашения и смена статусов контента идут через функции,
-- которые сами проверяют роль вызывающего.

-- 1. Таблицы ------------------------------------------------------------------
create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 80),
  owner_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists workspaces_owner_idx on public.workspaces (owner_id);

create table if not exists public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'smm', 'analyst', 'creator', 'viewer')),
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
create index if not exists workspace_members_user_idx on public.workspace_members (user_id);

create table if not exists public.workspace_invites (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  email text not null check (email = lower(trim(email)) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role text not null check (role in ('smm', 'analyst', 'creator', 'viewer')),
  invited_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (workspace_id, email)
);
create index if not exists workspace_invites_email_idx on public.workspace_invites (email);

-- Общие данные пространства: по одной JSON-записи на раздел (проекты, конкуренты, черновики…).
create table if not exists public.workspace_data (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  key text not null check (char_length(key) between 1 and 60),
  value jsonb not null,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (workspace_id, key)
);

create table if not exists public.content_reviews (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  item_id text not null check (char_length(item_id) between 1 and 200),
  title text not null default '',
  status text not null default 'Черновик' check (status in ('Черновик', 'На согласовании', 'Одобрен', 'В генерации', 'Готов к проверке', 'Утверждён', 'Архивирован')),
  reason text,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (workspace_id, item_id)
);

create table if not exists public.content_review_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  item_id text not null,
  from_status text not null,
  to_status text not null,
  reason text,
  actor_id uuid references auth.users(id) on delete set null,
  actor_name text not null default '',
  actor_role text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists content_review_events_item_idx on public.content_review_events (workspace_id, item_id, created_at desc);

create table if not exists public.workspace_audit (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  actor_name text not null default '',
  actor_role text not null default '',
  action text not null check (char_length(action) between 1 and 60),
  title text not null check (char_length(title) between 1 and 300),
  details text check (details is null or char_length(details) <= 1000),
  target_link text check (target_link is null or char_length(target_link) <= 200),
  created_at timestamptz not null default now()
);
create index if not exists workspace_audit_ws_idx on public.workspace_audit (workspace_id, created_at desc);

-- 2. Вспомогательные функции ---------------------------------------------------
-- security definer: читают workspace_members в обход RLS, иначе политики зациклятся.
create or replace function public.workspace_role(p_workspace uuid)
returns text language sql stable security definer set search_path = '' as $$
  select role from public.workspace_members where workspace_id = p_workspace and user_id = auth.uid();
$$;

-- Какие разделы может менять роль. Совпадает с canWriteKey в src/lib/permissions.ts.
create or replace function public.workspace_can_write(p_workspace uuid, p_key text)
returns boolean language sql stable security definer set search_path = '' as $$
  select case public.workspace_role(p_workspace)
    when 'owner' then true
    when 'smm' then p_key <> 'workspace-settings'
    when 'analyst' then p_key in ('competitors', 'posts', 'comments', 'comments-digest', 'report-insights', 'hashtags-sets', 'team-notes', 'inspiration-cards')
    when 'creator' then p_key in ('studio-drafts', 'video-titles', 'content-calendar', 'team-notes', 'inspiration-cards')
    else false
  end;
$$;

-- Переходы статусов контента. Совпадает с src/lib/approval.ts.
create or replace function public.content_review_allowed(p_from text, p_to text, p_role text)
returns boolean language sql immutable set search_path = '' as $$
  select exists (
    select 1 from (values
      ('Черновик', 'На согласовании', array['owner', 'smm', 'creator']),
      ('На согласовании', 'Одобрен', array['owner']),
      ('На согласовании', 'Черновик', array['owner']),
      ('Одобрен', 'В генерации', array['owner', 'smm', 'creator']),
      ('В генерации', 'Готов к проверке', array['owner', 'smm', 'creator']),
      ('Готов к проверке', 'Утверждён', array['owner']),
      ('Готов к проверке', 'В генерации', array['owner']),
      ('Утверждён', 'Архивирован', array['owner'])
    ) as t(from_status, to_status, roles)
    where t.from_status = p_from and t.to_status = p_to and p_role = any (t.roles)
  );
$$;

create or replace function public.content_review_is_rejection(p_from text, p_to text)
returns boolean language sql immutable set search_path = '' as $$
  select (p_from, p_to) in (('На согласовании', 'Черновик'), ('Готов к проверке', 'В генерации'));
$$;

create or replace function public.workspace_actor_name()
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(trim(display_name), ''), split_part(email, '@', 1), '') from public.profiles where id = auth.uid();
$$;

-- 3. RLS: читать могут только участники ----------------------------------------
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.workspace_invites enable row level security;
alter table public.workspace_data enable row level security;
alter table public.content_reviews enable row level security;
alter table public.content_review_events enable row level security;
alter table public.workspace_audit enable row level security;

drop policy if exists "Members read workspace" on public.workspaces;
create policy "Members read workspace" on public.workspaces
  for select to authenticated using ((select public.workspace_role(id)) is not null);

drop policy if exists "Members read members" on public.workspace_members;
create policy "Members read members" on public.workspace_members
  for select to authenticated using ((select public.workspace_role(workspace_id)) is not null);

drop policy if exists "Members read invites" on public.workspace_invites;
create policy "Members read invites" on public.workspace_invites
  for select to authenticated using ((select public.workspace_role(workspace_id)) is not null);

drop policy if exists "Members read data" on public.workspace_data;
create policy "Members read data" on public.workspace_data
  for select to authenticated using ((select public.workspace_role(workspace_id)) is not null);
drop policy if exists "Roles create data" on public.workspace_data;
create policy "Roles create data" on public.workspace_data
  for insert to authenticated with check ((select public.workspace_can_write(workspace_id, key)));
drop policy if exists "Roles update data" on public.workspace_data;
create policy "Roles update data" on public.workspace_data
  for update to authenticated using ((select public.workspace_can_write(workspace_id, key)))
  with check ((select public.workspace_can_write(workspace_id, key)));
drop policy if exists "Owner deletes data" on public.workspace_data;
create policy "Owner deletes data" on public.workspace_data
  for delete to authenticated using ((select public.workspace_role(workspace_id)) = 'owner');

drop policy if exists "Members read reviews" on public.content_reviews;
create policy "Members read reviews" on public.content_reviews
  for select to authenticated using ((select public.workspace_role(workspace_id)) is not null);
drop policy if exists "Members read review events" on public.content_review_events;
create policy "Members read review events" on public.content_review_events
  for select to authenticated using ((select public.workspace_role(workspace_id)) is not null);

drop policy if exists "Members read audit" on public.workspace_audit;
create policy "Members read audit" on public.workspace_audit
  for select to authenticated using ((select public.workspace_role(workspace_id)) is not null);
drop policy if exists "Editors write audit" on public.workspace_audit;
create policy "Editors write audit" on public.workspace_audit
  for insert to authenticated with check ((select public.workspace_role(workspace_id)) in ('owner', 'smm', 'analyst', 'creator'));

-- Автора записи журнала подставляет база, подделать его из браузера нельзя.
create or replace function public.workspace_audit_fill_actor()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null then
    new.actor_id := auth.uid();
    new.actor_name := coalesce(public.workspace_actor_name(), '');
    new.actor_role := coalesce(public.workspace_role(new.workspace_id), '');
  end if;
  new.created_at := now();
  return new;
end;
$$;
drop trigger if exists workspace_audit_fill_actor on public.workspace_audit;
create trigger workspace_audit_fill_actor before insert on public.workspace_audit
  for each row execute function public.workspace_audit_fill_actor();

create or replace function public.workspace_data_touch()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists workspace_data_touch on public.workspace_data;
create trigger workspace_data_touch before insert or update on public.workspace_data
  for each row execute function public.workspace_data_touch();

-- 4. Функции для приложения ----------------------------------------------------
-- Вызывается после входа: принимает приглашения на почту пользователя и, если у
-- него ещё нет ни одного пространства, создаёт личное, где он владелец.
create or replace function public.workspace_bootstrap()
returns table (workspace_id uuid, name text, role text, owner_id uuid)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_ws uuid;
  v_name text;
begin
  if v_uid is null then raise exception 'Войдите в аккаунт' using errcode = '42501'; end if;

  if v_email <> '' then
    insert into public.workspace_members (workspace_id, user_id, role)
    select i.workspace_id, v_uid, i.role from public.workspace_invites i where i.email = v_email
    on conflict on constraint workspace_members_pkey do nothing;
    insert into public.workspace_audit (workspace_id, actor_id, actor_name, actor_role, action, title)
    select i.workspace_id, v_uid, coalesce(public.workspace_actor_name(), v_email), i.role, 'member_joined', 'Участник принял приглашение: ' || v_email
    from public.workspace_invites i where i.email = v_email;
    delete from public.workspace_invites i where i.email = v_email;
  end if;

  if not exists (select 1 from public.workspace_members m where m.user_id = v_uid) then
    v_name := coalesce(nullif(public.workspace_actor_name(), ''), 'Моё');
    insert into public.workspaces (name, owner_id) values (left('Пространство: ' || v_name, 80), v_uid) returning id into v_ws;
    insert into public.workspace_members (workspace_id, user_id, role) values (v_ws, v_uid, 'owner');
  end if;

  return query
    select w.id, w.name, m.role, w.owner_id
    from public.workspace_members m join public.workspaces w on w.id = m.workspace_id
    where m.user_id = v_uid
    order by (m.role = 'owner') desc, w.created_at;
end;
$$;

create or replace function public.workspace_create(p_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_ws uuid;
begin
  if auth.uid() is null then raise exception 'Войдите в аккаунт' using errcode = '42501'; end if;
  insert into public.workspaces (name, owner_id) values (trim(p_name), auth.uid()) returning id into v_ws;
  insert into public.workspace_members (workspace_id, user_id, role) values (v_ws, auth.uid(), 'owner');
  insert into public.workspace_audit (workspace_id, action, title) values (v_ws, 'workspace_created', 'Создано рабочее пространство «' || trim(p_name) || '»');
  return v_ws;
end;
$$;

create or replace function public.workspace_rename(p_workspace uuid, p_name text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.workspace_role(p_workspace) is distinct from 'owner' then raise exception 'Переименовать пространство может только владелец' using errcode = '42501'; end if;
  update public.workspaces set name = trim(p_name) where id = p_workspace;
  insert into public.workspace_audit (workspace_id, action, title) values (p_workspace, 'workspace_renamed', 'Пространство переименовано в «' || trim(p_name) || '»');
end;
$$;

create or replace function public.workspace_delete(p_workspace uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.workspace_role(p_workspace) is distinct from 'owner' then raise exception 'Удалить пространство может только владелец' using errcode = '42501'; end if;
  delete from public.workspaces where id = p_workspace;
end;
$$;

-- Участники с именами из профилей (профили других людей напрямую не читаются).
create or replace function public.workspace_member_list(p_workspace uuid)
returns table (user_id uuid, name text, email text, avatar_url text, role text, joined_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if public.workspace_role(p_workspace) is null then raise exception 'Нет доступа к пространству' using errcode = '42501'; end if;
  return query
    select m.user_id, coalesce(nullif(trim(p.display_name), ''), split_part(p.email, '@', 1), 'Участник'), coalesce(p.email, ''), p.avatar_url, m.role, m.created_at
    from public.workspace_members m left join public.profiles p on p.id = m.user_id
    where m.workspace_id = p_workspace
    order by (m.role = 'owner') desc, m.created_at;
end;
$$;

create or replace function public.workspace_invite(p_workspace uuid, p_email text, p_role text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_email text := lower(trim(p_email)); v_user uuid;
begin
  if public.workspace_role(p_workspace) is distinct from 'owner' then raise exception 'Приглашать участников может только владелец' using errcode = '42501'; end if;
  if p_role not in ('smm', 'analyst', 'creator', 'viewer') then raise exception 'Недопустимая роль' using errcode = '22023'; end if;
  select id into v_user from auth.users where lower(email) = v_email;
  if v_user is not null and exists (select 1 from public.workspace_members where workspace_id = p_workspace and user_id = v_user) then
    raise exception 'Этот участник уже в команде' using errcode = '23505';
  end if;
  insert into public.workspace_invites (workspace_id, email, role, invited_by) values (p_workspace, v_email, p_role, auth.uid())
  on conflict (workspace_id, email) do update set role = excluded.role, invited_by = excluded.invited_by, created_at = now();
  insert into public.workspace_audit (workspace_id, action, title, details) values (p_workspace, 'member_invited', 'Приглашение для ' || v_email, 'Роль: ' || p_role);
end;
$$;

create or replace function public.workspace_cancel_invite(p_invite uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_ws uuid; v_email text;
begin
  select workspace_id, email into v_ws, v_email from public.workspace_invites where id = p_invite;
  if v_ws is null then return; end if;
  if public.workspace_role(v_ws) is distinct from 'owner' then raise exception 'Отменить приглашение может только владелец' using errcode = '42501'; end if;
  delete from public.workspace_invites where id = p_invite;
  insert into public.workspace_audit (workspace_id, action, title) values (v_ws, 'invite_cancelled', 'Приглашение отменено: ' || v_email);
end;
$$;

create or replace function public.workspace_set_role(p_workspace uuid, p_user uuid, p_role text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_old text;
begin
  if public.workspace_role(p_workspace) is distinct from 'owner' then raise exception 'Менять роли может только владелец' using errcode = '42501'; end if;
  if p_role not in ('smm', 'analyst', 'creator', 'viewer') then raise exception 'Недопустимая роль' using errcode = '22023'; end if;
  select role into v_old from public.workspace_members where workspace_id = p_workspace and user_id = p_user;
  if v_old is null then raise exception 'Участник не найден' using errcode = 'P0002'; end if;
  if v_old = 'owner' then raise exception 'Роль владельца изменить нельзя' using errcode = '42501'; end if;
  update public.workspace_members set role = p_role where workspace_id = p_workspace and user_id = p_user;
  insert into public.workspace_audit (workspace_id, action, title, details)
  select p_workspace, 'role_changed', 'Изменена роль участника ' || coalesce(p.email, p_user::text), v_old || ' → ' || p_role
  from (select 1) s left join public.profiles p on p.id = p_user;
end;
$$;

-- Владелец удаляет участника; участник (не владелец) может выйти сам.
create or replace function public.workspace_remove_member(p_workspace uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_role text;
begin
  select role into v_role from public.workspace_members where workspace_id = p_workspace and user_id = p_user;
  if v_role is null then return; end if;
  if v_role = 'owner' then raise exception 'Владельца нельзя удалить из пространства' using errcode = '42501'; end if;
  if p_user <> auth.uid() and public.workspace_role(p_workspace) is distinct from 'owner' then
    raise exception 'Удалять участников может только владелец' using errcode = '42501';
  end if;
  insert into public.workspace_audit (workspace_id, action, title)
  select p_workspace, 'member_removed', 'Участник удалён из команды: ' || coalesce(p.email, p_user::text)
  from (select 1) s left join public.profiles p on p.id = p_user;
  delete from public.workspace_members where workspace_id = p_workspace and user_id = p_user;
end;
$$;

-- Смена статуса контента. Проверяет роль, допустимость перехода и причину отклонения,
-- записывает историю согласования и журнал.
create or replace function public.content_review_transition(p_workspace uuid, p_item text, p_title text, p_to text, p_reason text default null)
returns public.content_reviews
language plpgsql security definer set search_path = '' as $$
declare
  v_role text := public.workspace_role(p_workspace);
  v_from text;
  v_reject boolean;
  v_row public.content_reviews;
begin
  if auth.uid() is null or v_role is null then raise exception 'Нет доступа к пространству' using errcode = '42501'; end if;
  select status into v_from from public.content_reviews where workspace_id = p_workspace and item_id = p_item for update;
  v_from := coalesce(v_from, 'Черновик');
  if not public.content_review_allowed(v_from, p_to, v_role) then
    raise exception 'Переход «%» → «%» недоступен для вашей роли', v_from, p_to using errcode = '42501';
  end if;
  v_reject := public.content_review_is_rejection(v_from, p_to);
  if v_reject and char_length(trim(coalesce(p_reason, ''))) < 5 then
    raise exception 'Укажите причину отклонения (не менее 5 символов)' using errcode = '22023';
  end if;

  insert into public.content_reviews (workspace_id, item_id, title, status, reason, updated_by, updated_at)
  values (p_workspace, p_item, left(coalesce(p_title, ''), 200), p_to, case when v_reject then left(trim(p_reason), 1000) end, auth.uid(), now())
  on conflict (workspace_id, item_id) do update
    set title = excluded.title, status = excluded.status, reason = excluded.reason, updated_by = excluded.updated_by, updated_at = excluded.updated_at
  returning * into v_row;

  insert into public.content_review_events (workspace_id, item_id, from_status, to_status, reason, actor_id, actor_name, actor_role)
  values (p_workspace, p_item, v_from, p_to, v_row.reason, auth.uid(), coalesce(public.workspace_actor_name(), ''), v_role);

  insert into public.workspace_audit (workspace_id, action, title, details, target_link)
  values (p_workspace, case when v_reject then 'content_rejected' else 'content_status' end,
    left('«' || coalesce(nullif(p_title, ''), p_item) || '»: ' || v_from || ' → ' || p_to, 300), v_row.reason, '/video-studio/');
  return v_row;
end;
$$;

-- 5. Доступ к функциям ---------------------------------------------------------
do $$
declare f text;
begin
  foreach f in array array[
    'workspace_role(uuid)', 'workspace_can_write(uuid, text)', 'content_review_allowed(text, text, text)',
    'content_review_is_rejection(text, text)', 'workspace_actor_name()', 'workspace_bootstrap()',
    'workspace_create(text)', 'workspace_rename(uuid, text)', 'workspace_delete(uuid)', 'workspace_member_list(uuid)',
    'workspace_invite(uuid, text, text)', 'workspace_cancel_invite(uuid)', 'workspace_set_role(uuid, uuid, text)',
    'workspace_remove_member(uuid, uuid)', 'content_review_transition(uuid, text, text, text, text)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['workspace_audit_fill_actor()', 'workspace_data_touch()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
end;
$$;
