"use client";

import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/** false, если переменные окружения не заданы (см. .env.example). */
export const supabaseConfigured = Boolean(url && key);

// Publishable-ключ безопасен для браузера: доступ к данным ограничивают политики RLS.
export const supabase = createClient(url ?? "http://localhost:54321", key ?? "missing-key", {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

/** Приводит ошибки Supabase Auth к понятным русским сообщениям. */
export function authErrorMessage(error: { message: string; code?: string }): string {
  const code = error.code ?? "";
  const text = error.message.toLowerCase();
  if (code === "invalid_credentials" || text.includes("invalid login credentials")) return "Неверная почта или пароль.";
  if (code === "email_not_confirmed" || text.includes("email not confirmed")) return "Почта не подтверждена. Откройте письмо со ссылкой подтверждения.";
  if (code === "user_already_exists" || text.includes("already registered")) return "Аккаунт с этой почтой уже существует. Войдите в него.";
  if (code === "weak_password" || text.includes("password should")) return "Пароль слишком простой. Используйте не менее 8 символов.";
  if (code === "over_email_send_rate_limit" || code === "over_request_rate_limit" || text.includes("rate limit")) return "Слишком много попыток. Подождите немного и повторите.";
  if (text.includes("failed to fetch") || text.includes("network")) return "Нет связи с сервером. Проверьте интернет и повторите.";
  return error.message;
}
