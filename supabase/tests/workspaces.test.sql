-- Проверка прав на уровне базы: владелец, SMM, креатор, наблюдатель и посторонний.
-- Запуск: supabase/tests/run.sh (нужен локальный PostgreSQL 15+). Каждая проверка падает с «ПРОВАЛ» или «НЕ УПАЛО».
\set ON_ERROR_STOP on
insert into auth.users(id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-00000000000a','owner@x.kz','{"display_name":"Медет"}'),
 ('00000000-0000-0000-0000-00000000000b','smm@x.kz','{"display_name":"Аманкос"}'),
 ('00000000-0000-0000-0000-00000000000c','creator@x.kz','{"display_name":"Олжас"}'),
 ('00000000-0000-0000-0000-00000000000d','viewer@x.kz','{}'),
 ('00000000-0000-0000-0000-00000000000e','stranger@x.kz','{}');
create or replace function public.t_login(u text) returns void language sql security definer as $$
  select set_config('request.jwt.claim.sub', (select id::text from auth.users where email=u), false),
         set_config('request.jwt.claims', json_build_object('sub',(select id from auth.users where email=u),'email',u)::text, false); $$;
grant execute on function public.t_login(text) to authenticated;
create or replace function public.t_expect_fail(q text, label text) returns text language plpgsql as $$
begin execute q; raise exception 'НЕ УПАЛО: %', label;
exception when others then if sqlerrm like 'НЕ УПАЛО%' then raise; end if; return 'ok ('||label||'): '||sqlerrm; end $$;
grant execute on function public.t_expect_fail(text,text) to authenticated;
create table public.t_ws(id uuid); grant all on public.t_ws to authenticated;
create or replace function public.t_assert(ok boolean, label text) returns text language plpgsql as $$
begin if not coalesce(ok, false) then raise exception 'ПРОВАЛ: %', label; end if; return 'ok: ' || label; end $$;
grant execute on function public.t_assert(boolean,text) to authenticated;

set role authenticated;
select t_login('owner@x.kz');
insert into t_ws select workspace_id from workspace_bootstrap();
select t_assert((select role from workspace_bootstrap() limit 1) = 'owner', 'при первом входе создаётся своё пространство, пользователь — владелец');
select workspace_invite((select id from t_ws), 'SMM@x.kz ', 'smm');
select workspace_invite((select id from t_ws), 'creator@x.kz', 'creator');
select workspace_invite((select id from t_ws), 'viewer@x.kz', 'viewer');
select t_expect_fail($$select workspace_invite((select id from t_ws), 'z@x.kz', 'owner')$$, 'нельзя пригласить владельцем');
insert into workspace_data(workspace_id,key,value) values ((select id from t_ws),'projects','[1]');

select t_login('smm@x.kz');
select t_assert((select role from workspace_bootstrap() where workspace_id = (select id from t_ws)) = 'smm', 'приглашение принимается при входе с ролью smm');
insert into workspace_data(workspace_id,key,value) values ((select id from t_ws),'competitors','[2]');
update workspace_data set value='[1,2]' where key='projects';
select t_expect_fail($$select workspace_invite((select id from t_ws), 'q@x.kz', 'viewer')$$, 'smm не приглашает');
select t_expect_fail($$insert into workspace_data(workspace_id,key,value) values ((select id from t_ws),'workspace-settings','{}')$$, 'smm не меняет настройки');

select t_login('creator@x.kz'); select t_assert((select count(*) from workspace_bootstrap()) = 1, 'креатор попал в пространство');
select t_expect_fail($$insert into workspace_data(workspace_id,key,value) values ((select id from t_ws),'competitors','[3]') on conflict (workspace_id,key) do update set value=excluded.value$$, 'креатор не меняет конкурентов');
select t_assert((select status from content_review_transition((select id from t_ws),'d1','Ролик','На согласовании')) = 'На согласовании', 'креатор отправляет на согласование');
select t_expect_fail($$select content_review_transition((select id from t_ws),'d1','Ролик','Одобрен')$$, 'креатор не одобряет');

select t_login('viewer@x.kz'); select t_assert((select count(*) from workspace_bootstrap()) = 1, 'наблюдатель попал в пространство');
select t_assert((select count(*) from workspace_data) = 2, 'наблюдатель видит общие данные');
select t_expect_fail($$insert into workspace_data(workspace_id,key,value) values ((select id from t_ws),'team-notes','[]')$$, 'наблюдатель не пишет');
select t_expect_fail($$insert into workspace_audit(workspace_id,action,title) values ((select id from t_ws),'x','y')$$, 'наблюдатель не пишет журнал');

select t_login('owner@x.kz');
select t_expect_fail($$select content_review_transition((select id from t_ws),'d1','Ролик','Черновик','нет')$$, 'причина короче 5');
select t_assert((select reason from content_review_transition((select id from t_ws),'d1','Ролик','Черновик','Слишком длинное вступление')) = 'Слишком длинное вступление', 'причина отклонения сохраняется');
select t_login('creator@x.kz'); select status from content_review_transition((select id from t_ws),'d1','Ролик','На согласовании');
select t_login('owner@x.kz'); select status from content_review_transition((select id from t_ws),'d1','Ролик','Одобрен');
select t_login('creator@x.kz'); select status from content_review_transition((select id from t_ws),'d1','Ролик','В генерации');
select status from content_review_transition((select id from t_ws),'d1','Ролик','Готов к проверке');
select t_login('owner@x.kz'); select status from content_review_transition((select id from t_ws),'d1','Ролик','Утверждён');
select t_expect_fail($$select content_review_transition((select id from t_ws),'d1','Ролик','Черновик','какая-то причина')$$, 'из утверждённого назад нельзя');
select t_assert((select count(*) from content_review_events) = 7, 'каждый переход записан в историю');
select t_assert((select string_agg(actor_role, ',' order by created_at) from content_review_events) = 'creator,owner,creator,owner,creator,creator,owner', 'в истории роли участников');
select t_assert((select count(*) from workspace_member_list((select id from t_ws))) = 4, 'список участников с именами');
select workspace_set_role((select id from t_ws), '00000000-0000-0000-0000-00000000000d', 'analyst');
select t_expect_fail($$select workspace_set_role((select id from t_ws), '00000000-0000-0000-0000-00000000000a', 'viewer')$$, 'владельца не понизить');
insert into workspace_audit(workspace_id,action,title,actor_name) values ((select id from t_ws),'note','проверка','Подделка');
select t_assert((select actor_name from workspace_audit where title = 'проверка') = 'Медет', 'автора журнала подставляет база, подделать нельзя');

select t_login('stranger@x.kz'); select t_assert((select count(*) from workspace_bootstrap()) = 1, 'посторонний получает только своё пространство');
select t_assert((select count(*) from workspace_data where workspace_id=(select id from t_ws)) = 0, 'посторонний не видит чужие данные');
select t_assert((select count(*) from workspace_audit where workspace_id=(select id from t_ws)) = 0, 'посторонний не видит чужой журнал');
select t_expect_fail($$select workspace_member_list((select id from t_ws))$$, 'чужой не видит участников');
select t_expect_fail($$select content_review_transition((select id from t_ws),'d1','x','Архивирован')$$, 'чужой не меняет статус');
select t_expect_fail($$insert into workspace_data(workspace_id,key,value) values ((select id from t_ws),'projects','[]')$$, 'чужой не пишет');
select t_login('smm@x.kz'); update content_reviews set status='Черновик';
select t_assert((select status from content_reviews) = 'Утверждён', 'статус нельзя изменить в обход проверки');
select t_login('creator@x.kz'); select workspace_remove_member((select id from t_ws), '00000000-0000-0000-0000-00000000000c');
select t_assert((select count(*) from workspace_members where workspace_id=(select id from t_ws) and user_id='00000000-0000-0000-0000-00000000000c') = 0, 'участник может выйти из пространства');
