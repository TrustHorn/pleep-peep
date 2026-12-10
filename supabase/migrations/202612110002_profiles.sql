-- Профили: оформление (баннер, цвет, «о себе»), контакты, часовой пояс, «был(а) в сети» с приватностью.
-- Чужой профиль видят только коллеги — те, с кем есть общее рабочее пространство.
-- Применять после 202612110001_chat_and_calls.sql. Можно запускать повторно.

-- 1. Поля профиля -----------------------------------------------------------------
alter table public.profiles add column if not exists bio text;
alter table public.profiles add column if not exists city text;
alter table public.profiles add column if not exists timezone text;
alter table public.profiles add column if not exists banner_url text;
alter table public.profiles add column if not exists banner_color text;
alter table public.profiles add column if not exists accent_color text;
alter table public.profiles add column if not exists socials jsonb not null default '{}'::jsonb;
alter table public.profiles add column if not exists last_seen_at timestamptz;
alter table public.profiles add column if not exists show_last_seen boolean not null default true;

do $$
declare c record;
begin
  for c in select * from (values
    ('profiles_bio_length', 'bio is null or char_length(bio) <= 300'),
    ('profiles_city_length', 'city is null or char_length(city) <= 60'),
    ('profiles_timezone_length', 'timezone is null or char_length(timezone) <= 60'),
    ('profiles_banner_color_hex', 'banner_color is null or banner_color ~ ''^#[0-9a-fA-F]{6}$'''),
    ('profiles_accent_color_hex', 'accent_color is null or accent_color ~ ''^#[0-9a-fA-F]{6}$'''),
    ('profiles_socials_object', 'jsonb_typeof(socials) = ''object'' and pg_column_size(socials) <= 2000'),
    ('profiles_banner_url_https', 'banner_url is null or banner_url ~ ''^https://''')
  ) as t(name, expr) loop
    if not exists (select 1 from pg_constraint where conname = c.name) then
      execute format('alter table public.profiles add constraint %I check (%s)', c.name, c.expr);
    end if;
  end loop;
end $$;

-- 2. Баннеры профиля в Storage: публичное чтение, запись только в свою папку -------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-banners', 'profile-banners', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

do $$
declare p record;
begin
  for p in select * from (values
    ('Баннеры: чтение', 'select', 'bucket_id = ''profile-banners''', null),
    ('Баннеры: загрузка своего', 'insert', null, 'bucket_id = ''profile-banners'' and (storage.foldername(name))[1] = (select auth.uid())::text'),
    ('Баннеры: замена своего', 'update', 'bucket_id = ''profile-banners'' and (storage.foldername(name))[1] = (select auth.uid())::text', 'bucket_id = ''profile-banners'' and (storage.foldername(name))[1] = (select auth.uid())::text'),
    ('Баннеры: удаление своего', 'delete', 'bucket_id = ''profile-banners'' and (storage.foldername(name))[1] = (select auth.uid())::text', null)
  ) as t(name, cmd, using_expr, check_expr) loop
    if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = p.name) then
      execute format('create policy %I on storage.objects for %s %s %s %s', p.name, p.cmd,
        case when p.cmd = 'select' then '' else 'to authenticated' end,
        case when p.using_expr is not null then 'using (' || p.using_expr || ')' else '' end,
        case when p.check_expr is not null then 'with check (' || p.check_expr || ')' else '' end);
    end if;
  end loop;
end $$;

-- 3. Функции ---------------------------------------------------------------------------
-- Есть ли общее рабочее пространство с пользователем.
create or replace function public.shares_workspace_with(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.workspace_members a join public.workspace_members b on a.workspace_id = b.workspace_id
    where a.user_id = auth.uid() and b.user_id = p_user
  );
$$;

-- Отметка «был(а) в сети»: не чаще раза в 30 секунд.
create or replace function public.profile_touch()
returns void language sql security definer set search_path = '' as $$
  update public.profiles set last_seen_at = now()
  where id = auth.uid() and (last_seen_at is null or last_seen_at < now() - interval '30 seconds');
$$;

-- Профиль для просмотра: свой — полностью, коллеги — без скрытого «был(а) в сети», остальным недоступен.
create or replace function public.profile_view(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_self boolean := p_user = auth.uid();
  v_profile public.profiles;
  v_created timestamptz;
begin
  if auth.uid() is null then raise exception 'Войдите в аккаунт' using errcode = '42501'; end if;
  if not v_self and not public.shares_workspace_with(p_user) then
    raise exception 'Профиль доступен только коллегам по рабочему пространству' using errcode = '42501';
  end if;
  select * into v_profile from public.profiles where id = p_user;
  if v_profile.id is null then raise exception 'Профиль не найден' using errcode = 'P0002'; end if;
  select created_at into v_created from auth.users where id = p_user;
  return jsonb_build_object(
    'id', v_profile.id,
    'name', coalesce(nullif(trim(v_profile.display_name), ''), split_part(v_profile.email, '@', 1)),
    'email', v_profile.email,
    'avatar_url', v_profile.avatar_url,
    'banner_url', v_profile.banner_url,
    'banner_color', v_profile.banner_color,
    'accent_color', v_profile.accent_color,
    'bio', v_profile.bio,
    'city', v_profile.city,
    'timezone', v_profile.timezone,
    'socials', v_profile.socials,
    'status_text', v_profile.status_text,
    'created_at', v_created,
    'last_seen_at', case when v_self or v_profile.show_last_seen then v_profile.last_seen_at end,
    'last_seen_hidden', not v_self and not v_profile.show_last_seen,
    'workspaces', coalesce((
      select jsonb_agg(jsonb_build_object('id', w.id, 'name', w.name, 'role', m.role) order by w.created_at)
      from public.workspace_members m join public.workspaces w on w.id = m.workspace_id
      where m.user_id = p_user
        and (v_self or exists (select 1 from public.workspace_members me where me.workspace_id = m.workspace_id and me.user_id = auth.uid()))
    ), '[]'::jsonb),
    'activity', coalesce((
      select jsonb_agg(row_to_json(t)) from (
        select a.title, a.action, a.created_at, w.name as workspace
        from public.workspace_audit a join public.workspaces w on w.id = a.workspace_id
        where a.actor_id = p_user
          and exists (select 1 from public.workspace_members me where me.workspace_id = a.workspace_id and me.user_id = auth.uid())
        order by a.created_at desc limit 12
      ) t
    ), '[]'::jsonb),
    'stats', jsonb_build_object(
      'messages', (select count(*) from public.chat_messages c where c.author_id = p_user
        and exists (select 1 from public.workspace_members me where me.workspace_id = c.workspace_id and me.user_id = auth.uid())),
      'actions', (select count(*) from public.workspace_audit a where a.actor_id = p_user
        and exists (select 1 from public.workspace_members me where me.workspace_id = a.workspace_id and me.user_id = auth.uid()))
    )
  );
end;
$$;

-- Коллеги: все, с кем есть общее пространство.
create or replace function public.profile_colleagues()
returns table (user_id uuid, name text, avatar_url text, accent_color text, status_text text, city text, last_seen_at timestamptz, workspaces text[])
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if auth.uid() is null then raise exception 'Войдите в аккаунт' using errcode = '42501'; end if;
  return query
    select p.id, coalesce(nullif(trim(p.display_name), ''), split_part(p.email, '@', 1)), p.avatar_url, p.accent_color, p.status_text, p.city,
      case when p.show_last_seen then p.last_seen_at end,
      array_agg(distinct w.name order by w.name)
    from public.workspace_members me
    join public.workspace_members other on other.workspace_id = me.workspace_id and other.user_id <> me.user_id
    join public.profiles p on p.id = other.user_id
    join public.workspaces w on w.id = me.workspace_id
    where me.user_id = auth.uid()
    group by p.id
    order by max(p.last_seen_at) desc nulls last;
end;
$$;

-- Пространства, где пользователь — владелец и есть другие участники (мешают удалить аккаунт).
create or replace function public.account_blocking_workspaces()
returns table (workspace_id uuid, name text, members bigint)
language sql stable security definer set search_path = '' as $$
  select w.id, w.name, (select count(*) from public.workspace_members m where m.workspace_id = w.id)
  from public.workspaces w
  where w.owner_id = auth.uid()
    and exists (select 1 from public.workspace_members m where m.workspace_id = w.id and m.user_id <> auth.uid());
$$;

do $$
declare f text;
begin
  foreach f in array array['shares_workspace_with(uuid)', 'profile_touch()', 'profile_view(uuid)', 'profile_colleagues()', 'account_blocking_workspaces()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
