-- Проверка профилей: видимость только коллегам, приватность «был(а) в сети», баннеры.
\set ON_ERROR_STOP on
insert into auth.users(id, email, raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000000d1', 'pr-owner@x.kz', '{"display_name":"Аманкос"}'),
 ('00000000-0000-0000-0000-0000000000d2', 'pr-mate@x.kz', '{"display_name":"Олжас"}'),
 ('00000000-0000-0000-0000-0000000000d3', 'pr-stranger@x.kz', '{"display_name":"Чужой"}');
insert into public.profiles(id, email, display_name) values
 ('00000000-0000-0000-0000-0000000000d1', 'pr-owner@x.kz', 'Аманкос'),
 ('00000000-0000-0000-0000-0000000000d2', 'pr-mate@x.kz', 'Олжас'),
 ('00000000-0000-0000-0000-0000000000d3', 'pr-stranger@x.kz', 'Чужой') on conflict (id) do nothing;
create or replace function public.t_login(u text) returns void language sql security definer as $$
  select set_config('request.jwt.claim.sub', (select id::text from auth.users where email = u), false),
         set_config('request.jwt.claims', json_build_object('sub', (select id from auth.users where email = u), 'email', u)::text, false); $$;
grant execute on function public.t_login(text) to authenticated;
create or replace function public.t_assert(ok boolean, label text) returns text language plpgsql as $$
begin if not coalesce(ok, false) then raise exception 'ПРОВАЛ: %', label; end if; return 'ok: ' || label; end $$;
grant execute on function public.t_assert(boolean, text) to authenticated;
create or replace function public.t_expect_fail(q text, label text) returns text language plpgsql as $$
begin execute q; raise exception 'НЕ УПАЛО: %', label;
exception when others then if sqlerrm like 'НЕ УПАЛО%' then raise; end if; return 'ok (' || label || '): ' || sqlerrm; end $$;
grant execute on function public.t_expect_fail(text, text) to authenticated;

set role authenticated;
select t_login('pr-owner@x.kz'); select count(*) from workspace_bootstrap();
select workspace_invite((select workspace_id from workspace_members where user_id = '00000000-0000-0000-0000-0000000000d1' limit 1), 'pr-mate@x.kz', 'creator');
update profiles set bio = 'Снимаю ролики про кофе', banner_color = '#ef7956', accent_color = '#5b8fb9', city = 'Алматы', timezone = 'Asia/Almaty', socials = '{"instagram":"amankos"}', show_last_seen = false where id = '00000000-0000-0000-0000-0000000000d1';
select profile_touch();
select t_assert((select last_seen_at is not null from profiles where id = '00000000-0000-0000-0000-0000000000d1'), 'отметка «в сети» сохраняется');
select t_expect_fail($$update profiles set accent_color = 'red' where id = '00000000-0000-0000-0000-0000000000d1'$$, 'цвет только в формате #rrggbb');
select t_expect_fail($$update profiles set bio = repeat('я', 301) where id = '00000000-0000-0000-0000-0000000000d1'$$, '«о себе» не длиннее 300 символов');
select t_assert((profile_view('00000000-0000-0000-0000-0000000000d1') ->> 'last_seen_at') is not null, 'свой профиль показывает время в сети, даже если скрыто');

select t_login('pr-mate@x.kz'); select count(*) from workspace_bootstrap();
select t_assert((profile_view('00000000-0000-0000-0000-0000000000d1') ->> 'bio') = 'Снимаю ролики про кофе', 'коллега видит профиль');
select t_assert((profile_view('00000000-0000-0000-0000-0000000000d1') ->> 'last_seen_at') is null and (profile_view('00000000-0000-0000-0000-0000000000d1') ->> 'last_seen_hidden')::boolean, 'скрытое «был в сети» не видно коллегам');
select t_assert(jsonb_array_length(profile_view('00000000-0000-0000-0000-0000000000d1') -> 'workspaces') = 1, 'видны только общие пространства');
select t_assert((select count(*) from profile_colleagues()) = 1, 'список коллег');
update profiles set bio = 'взлом' where id = '00000000-0000-0000-0000-0000000000d1';
select t_assert((profile_view('00000000-0000-0000-0000-0000000000d1') ->> 'bio') = 'Снимаю ролики про кофе', 'чужой профиль не изменить');

select t_login('pr-stranger@x.kz'); select count(*) from workspace_bootstrap();
select t_expect_fail($$select profile_view('00000000-0000-0000-0000-0000000000d1')$$, 'посторонний не видит профиль');
select t_assert((select count(*) from profile_colleagues()) = 0, 'у постороннего нет коллег из чужой команды');
select t_assert((select count(*) from account_blocking_workspaces()) = 0, 'без команды аккаунт можно удалить');
select t_login('pr-owner@x.kz');
select t_assert((select count(*) from account_blocking_workspaces()) = 1, 'владелец команды с участниками должен сначала передать или удалить её');
reset role;
