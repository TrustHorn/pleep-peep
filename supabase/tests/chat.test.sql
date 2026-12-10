-- Проверка чата и созвонов: каналы, сообщения, реакции, realtime-доступ.
\set ON_ERROR_STOP on
insert into auth.users(id, email, raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000000c1', 'chat-owner@x.kz', '{"display_name":"Владелец чата"}'),
 ('00000000-0000-0000-0000-0000000000c2', 'chat-viewer@x.kz', '{"display_name":"Наблюдатель"}'),
 ('00000000-0000-0000-0000-0000000000c3', 'chat-stranger@x.kz', '{}');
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
create table public.t_chat(ws uuid, text_channel uuid, voice_channel uuid, msg uuid); grant all on public.t_chat to authenticated;
create or replace function public.t_topic(t text) returns void language sql as $$ select set_config('realtime.topic', t, false); $$;
grant execute on function public.t_topic(text) to authenticated;

set role authenticated;
select t_login('chat-owner@x.kz');
insert into t_chat(ws) select workspace_id from workspace_bootstrap() limit 1;
select workspace_invite((select ws from t_chat), 'chat-viewer@x.kz', 'viewer');
select t_assert((select count(*) from chat_ensure_channels((select ws from t_chat))) = 3, 'каналы по умолчанию созданы');
select t_assert((select count(*) from chat_ensure_channels((select ws from t_chat))) = 3, 'повторный вызов не дублирует каналы');
update t_chat set text_channel = (select id from chat_channels where kind = 'text' and name = 'общий'), voice_channel = (select id from chat_channels where kind = 'voice' limit 1);
insert into chat_messages(channel_id, workspace_id, author_id, body) values ((select text_channel from t_chat), (select ws from t_chat), '00000000-0000-0000-0000-0000000000c3', '  Привет, команда!  ');
update t_chat set msg = (select id from chat_messages limit 1);
select t_assert((select author_id from chat_messages) = '00000000-0000-0000-0000-0000000000c1' and (select body from chat_messages) = 'Привет, команда!', 'автора и пространство задаёт база, пробелы обрезаются');
select t_expect_fail($$insert into chat_messages(channel_id, workspace_id, body) values ((select voice_channel from t_chat), (select ws from t_chat), 'текст')$$, 'в голосовой канал не пишут');
update chat_messages set body = 'Привет, команда! 👋';
select t_assert((select edited_at is not null from chat_messages), 'правка помечается временем');

select t_login('chat-viewer@x.kz'); select count(*) from workspace_bootstrap();
select t_assert((select count(*) from chat_messages) = 1, 'наблюдатель читает чат');
insert into chat_messages(channel_id, workspace_id, body, reply_to) values ((select text_channel from t_chat), (select ws from t_chat), 'Отвечаю', (select msg from t_chat));
select t_assert((select reply_to from chat_messages where body = 'Отвечаю') = (select msg from t_chat), 'наблюдатель отвечает на сообщение');
insert into chat_reactions(message_id, workspace_id, emoji) values ((select msg from t_chat), (select ws from t_chat), '🔥');
select t_assert((select count(*) from chat_reactions) = 1, 'реакция поставлена');
update chat_messages set body = 'взлом' where id = (select msg from t_chat);
select t_assert((select body from chat_messages where id = (select msg from t_chat)) = 'Привет, команда! 👋', 'чужое сообщение не изменить');
delete from chat_messages where id = (select msg from t_chat);
select t_assert((select count(*) from chat_messages where id = (select msg from t_chat)) = 1, 'чужое сообщение не удалить');
select t_expect_fail($$insert into chat_channels(workspace_id, name, kind) values ((select ws from t_chat), 'мой канал', 'text')$$, 'наблюдатель не создаёт каналы');
select t_topic('ws:' || (select ws from t_chat) || ':call:x');
insert into realtime.messages(topic, extension, payload) values (realtime.topic(), 'broadcast', '{}');
select t_assert(true, 'участник отправляет сигналы звонка своего пространства');

select t_login('chat-stranger@x.kz'); select count(*) from workspace_bootstrap();
select t_assert((select count(*) from chat_messages) = 0 and (select count(*) from chat_channels where workspace_id = (select ws from t_chat)) = 0, 'посторонний не видит чат');
select t_expect_fail($$insert into chat_messages(channel_id, workspace_id, body) values ((select text_channel from t_chat), (select ws from t_chat), 'спам')$$, 'посторонний не пишет');
select t_expect_fail($$insert into realtime.messages(topic, extension, payload) values (realtime.topic(), 'broadcast', '{}')$$, 'посторонний не подключается к звонку');
select t_assert((select count(*) from realtime.messages) = 0, 'посторонний не читает сигналы звонка');
select t_expect_fail($$select chat_member_profiles((select ws from t_chat))$$, 'посторонний не видит профили');

select t_login('chat-owner@x.kz');
select t_assert((select count(*) from chat_member_profiles((select ws from t_chat))) = 2, 'профили участников для чата');
delete from chat_messages where body = 'Отвечаю';
select t_assert((select count(*) from chat_messages) = 1, 'владелец удаляет чужое сообщение');
reset role;
