-- Чат и созвоны команды: каналы, сообщения, реакции, статус профиля,
-- приватные realtime-каналы для «печатает…», присутствия и сигналинга звонков.
-- Применять после 202612100001_workspaces_and_approvals.sql. Можно запускать повторно:
-- политики создаются, только если их ещё нет.

-- 1. Статус в профиле («на созвоне до 15:00», «в отпуске») --------------------
alter table public.profiles add column if not exists status_text text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_status_text_length') then
    alter table public.profiles add constraint profiles_status_text_length check (status_text is null or char_length(status_text) <= 80);
  end if;
end $$;

-- 2. Таблицы ------------------------------------------------------------------
create table if not exists public.chat_channels (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 40),
  kind text not null check (kind in ('text', 'voice')),
  position int not null default 0,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (workspace_id, kind, name)
);
create index if not exists chat_channels_ws_idx on public.chat_channels (workspace_id, kind, position);

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references public.chat_channels(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  author_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 4000),
  reply_to uuid references public.chat_messages(id) on delete set null,
  edited_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists chat_messages_channel_idx on public.chat_messages (channel_id, created_at desc);
create index if not exists chat_messages_ws_idx on public.chat_messages (workspace_id);

create table if not exists public.chat_reactions (
  message_id uuid not null references public.chat_messages(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id, emoji)
);
create index if not exists chat_reactions_ws_idx on public.chat_reactions (workspace_id);

-- Для realtime: при удалении приходит вся старая строка (нужен workspace_id для фильтра).
alter table public.chat_messages replica identity full;
alter table public.chat_reactions replica identity full;

-- 3. Триггеры: пространство, автор и время задаёт база ----------------------------
create or replace function public.chat_message_before_write()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_kind text;
begin
  if tg_op = 'INSERT' then
    select workspace_id, kind into new.workspace_id, v_kind from public.chat_channels where id = new.channel_id;
    if new.workspace_id is null then raise exception 'Канал не найден' using errcode = 'P0002'; end if;
    if v_kind <> 'text' then raise exception 'Писать можно только в текстовый канал' using errcode = '22023'; end if;
    new.author_id := auth.uid();
    new.created_at := now();
    new.edited_at := null;
    if new.reply_to is not null and not exists (select 1 from public.chat_messages m where m.id = new.reply_to and m.channel_id = new.channel_id) then
      new.reply_to := null;
    end if;
  else
    -- Менять можно только текст своего сообщения.
    if new.channel_id is distinct from old.channel_id or new.workspace_id is distinct from old.workspace_id
       or new.author_id is distinct from old.author_id or new.created_at is distinct from old.created_at
       or new.reply_to is distinct from old.reply_to then
      raise exception 'Можно изменить только текст сообщения' using errcode = '42501';
    end if;
    if new.body is distinct from old.body then new.edited_at := now(); else new.edited_at := old.edited_at; end if;
  end if;
  new.body := btrim(new.body);
  return new;
end;
$$;
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'chat_message_before_write' and tgrelid = 'public.chat_messages'::regclass) then
    create trigger chat_message_before_write before insert or update on public.chat_messages
      for each row execute function public.chat_message_before_write();
  end if;
end $$;

create or replace function public.chat_reaction_before_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  select workspace_id into new.workspace_id from public.chat_messages where id = new.message_id;
  if new.workspace_id is null then raise exception 'Сообщение не найдено' using errcode = 'P0002'; end if;
  new.user_id := auth.uid();
  new.created_at := now();
  return new;
end;
$$;
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'chat_reaction_before_insert' and tgrelid = 'public.chat_reactions'::regclass) then
    create trigger chat_reaction_before_insert before insert on public.chat_reactions
      for each row execute function public.chat_reaction_before_insert();
  end if;
end $$;

-- 4. RLS -------------------------------------------------------------------------
alter table public.chat_channels enable row level security;
alter table public.chat_messages enable row level security;
alter table public.chat_reactions enable row level security;

do $$
declare p record;
begin
  for p in select * from (values
    ('chat_channels', 'Чат: каналы видят участники', 'select', '(select public.workspace_role(workspace_id)) is not null', null),
    ('chat_channels', 'Чат: создание каналов', 'insert', null, '(select public.workspace_role(workspace_id)) in (''owner'', ''smm'')'),
    ('chat_channels', 'Чат: изменение каналов', 'update', '(select public.workspace_role(workspace_id)) in (''owner'', ''smm'')', '(select public.workspace_role(workspace_id)) in (''owner'', ''smm'')'),
    ('chat_channels', 'Чат: удаление каналов', 'delete', '(select public.workspace_role(workspace_id)) = ''owner''', null),
    ('chat_messages', 'Чат: чтение сообщений', 'select', '(select public.workspace_role(workspace_id)) is not null', null),
    ('chat_messages', 'Чат: отправка сообщений', 'insert', null, 'author_id = (select auth.uid()) and (select public.workspace_role(workspace_id)) is not null'),
    ('chat_messages', 'Чат: правка своего', 'update', 'author_id = (select auth.uid())', 'author_id = (select auth.uid()) and (select public.workspace_role(workspace_id)) is not null'),
    ('chat_messages', 'Чат: удаление сообщений', 'delete', 'author_id = (select auth.uid()) or (select public.workspace_role(workspace_id)) = ''owner''', null),
    ('chat_reactions', 'Чат: реакции видны', 'select', '(select public.workspace_role(workspace_id)) is not null', null),
    ('chat_reactions', 'Чат: поставить реакцию', 'insert', null, 'user_id = (select auth.uid()) and (select public.workspace_role(workspace_id)) is not null'),
    ('chat_reactions', 'Чат: снять реакцию', 'delete', 'user_id = (select auth.uid())', null)
  ) as t(tbl, name, cmd, using_expr, check_expr) loop
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = p.tbl and policyname = p.name) then
      execute format('create policy %I on public.%I for %s to authenticated %s %s', p.name, p.tbl, p.cmd,
        case when p.using_expr is not null then 'using (' || p.using_expr || ')' else '' end,
        case when p.check_expr is not null then 'with check (' || p.check_expr || ')' else '' end);
    end if;
  end loop;
end $$;

-- 5. Функции для приложения ---------------------------------------------------------
-- Создаёт каналы по умолчанию («общий» и «Созвон»), если в пространстве их ещё нет.
create or replace function public.chat_ensure_channels(p_workspace uuid)
returns setof public.chat_channels language plpgsql security definer set search_path = '' as $$
begin
  if public.workspace_role(p_workspace) is null then raise exception 'Нет доступа к пространству' using errcode = '42501'; end if;
  if not exists (select 1 from public.chat_channels where workspace_id = p_workspace) then
    insert into public.chat_channels (workspace_id, name, kind, position, created_by) values
      (p_workspace, 'общий', 'text', 0, auth.uid()),
      (p_workspace, 'идеи', 'text', 1, auth.uid()),
      (p_workspace, 'Созвон', 'voice', 0, auth.uid());
  end if;
  return query select * from public.chat_channels where workspace_id = p_workspace order by kind desc, position, created_at;
end;
$$;

-- Профили участников для чата: имя, аватар, роль и статус.
create or replace function public.chat_member_profiles(p_workspace uuid)
returns table (user_id uuid, name text, email text, avatar_url text, role text, status_text text, joined_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if public.workspace_role(p_workspace) is null then raise exception 'Нет доступа к пространству' using errcode = '42501'; end if;
  return query
    select m.user_id, coalesce(nullif(trim(p.display_name), ''), split_part(p.email, '@', 1), 'Участник'), coalesce(p.email, ''), p.avatar_url, m.role, p.status_text, m.created_at
    from public.workspace_members m left join public.profiles p on p.id = m.user_id
    where m.workspace_id = p_workspace
    order by (m.role = 'owner') desc, m.created_at;
end;
$$;

-- 6. Realtime: приватные каналы вида «ws:<id пространства>:…» только для участников -----
create or replace function public.realtime_topic_workspace()
returns uuid language plpgsql stable set search_path = '' as $$
declare v_topic text := (select realtime.topic());
begin
  if split_part(v_topic, ':', 1) <> 'ws' then return null; end if;
  return split_part(v_topic, ':', 2)::uuid;
exception when others then
  return null;
end;
$$;

do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'realtime' and tablename = 'messages' and policyname = 'pleep: чтение каналов') then
    create policy "pleep: чтение каналов" on realtime.messages for select to authenticated
      using (extension in ('broadcast', 'presence') and (select public.workspace_role(public.realtime_topic_workspace())) is not null);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'realtime' and tablename = 'messages' and policyname = 'pleep: отправка в каналы') then
    create policy "pleep: отправка в каналы" on realtime.messages for insert to authenticated
      with check (extension in ('broadcast', 'presence') and (select public.workspace_role(public.realtime_topic_workspace())) is not null);
  end if;
end $$;

-- Новые сообщения и реакции приходят в браузер сразу (с учётом RLS).
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'chat_messages') then
      alter publication supabase_realtime add table public.chat_messages;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'chat_reactions') then
      alter publication supabase_realtime add table public.chat_reactions;
    end if;
  end if;
end $$;

-- 7. Доступ к функциям ---------------------------------------------------------------
do $$
declare f text;
begin
  foreach f in array array['chat_ensure_channels(uuid)', 'chat_member_profiles(uuid)', 'realtime_topic_workspace()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['chat_message_before_write()', 'chat_reaction_before_insert()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;
