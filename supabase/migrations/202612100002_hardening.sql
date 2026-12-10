-- Закрывает доступ без входа к служебным функциям из миграции 202612080001
-- (замечание Supabase Security Advisor). Можно запускать повторно.
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;
-- Триггерная функция не должна вызываться напрямую через API.
revoke all on function public.protect_profile_role() from public, anon, authenticated;
-- Служебная функция имени для журнала используется только внутри других функций.
revoke all on function public.workspace_actor_name() from public, anon, authenticated;
