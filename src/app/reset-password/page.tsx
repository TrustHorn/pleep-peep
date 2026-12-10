"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { AuthCard, Icon } from "@/components/ui";
import { siteUrl, useAuth } from "@/components/auth-context";
import { authErrorMessage, supabase, supabaseConfigured } from "@/lib/supabase";

/**
 * Восстановление пароля: 1) письмо со ссылкой; 2) по ссылке Supabase открывает сессию восстановления,
 * и здесь задаётся новый пароль.
 */
export default function ResetPasswordPage() {
  const router = useRouter();
  const { user } = useAuth();
  const [recovery, setRecovery] = useState(() => typeof window !== "undefined" && /type=recovery/.test(window.location.hash));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event) => { if (event === "PASSWORD_RECOVERY") setRecovery(true); });
    return () => data.subscription.unsubscribe();
  }, []);

  async function requestLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) { setError("Введите корректный адрес почты."); return; }
    if (!supabaseConfigured) { setError("Сервис входа не настроен."); return; }
    setBusy(true);
    const { error: requestError } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo: siteUrl("/reset-password/") });
    setBusy(false);
    if (requestError) { setError(authErrorMessage(requestError)); return; }
    setSent(true);
  }

  async function savePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password.length < 8) { setError("Пароль должен содержать не менее 8 символов."); return; }
    if (password !== repeat) { setError("Пароли не совпадают."); return; }
    setBusy(true);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (updateError) { setError(authErrorMessage(updateError)); return; }
    router.replace("/dashboard/");
  }

  if (recovery && user) return <AuthCard title="Новый пароль" description={`Задайте новый пароль для ${user.email}.`} footer={<Link href="/login/" className="font-semibold text-accent hover:underline">Ко входу</Link>}>
    <form onSubmit={savePassword} className="space-y-4" noValidate>
      <div><label htmlFor="new-password" className="field-label">Новый пароль</label><input id="new-password" type="password" autoComplete="new-password" className="input" value={password} onChange={(event) => { setPassword(event.target.value); setError(""); }}/></div>
      <div><label htmlFor="new-repeat" className="field-label">Повторите пароль</label><input id="new-repeat" type="password" autoComplete="new-password" className="input" value={repeat} onChange={(event) => { setRepeat(event.target.value); setError(""); }}/></div>
      {error && <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-xs text-danger">{error}</p>}
      <button type="submit" disabled={busy} className="btn btn-primary w-full"><Icon name="lock" size={16}/>{busy ? "Сохраняем…" : "Сохранить пароль"}</button>
    </form>
  </AuthCard>;

  if (sent) return <AuthCard title="Проверьте почту" description={`Если аккаунт с адресом ${email.trim()} существует, мы отправили на него ссылку для смены пароля. Ссылка действует ограниченное время.`} footer={<Link href="/login/" className="font-semibold text-accent hover:underline">Вернуться ко входу</Link>}>
    <p className="text-xs leading-6 text-muted">Письмо не пришло? Проверьте папку «Спам» или запросите ссылку ещё раз через минуту.</p>
  </AuthCard>;

  return <AuthCard title="Восстановление пароля" description="Укажите почту аккаунта — пришлём ссылку для смены пароля." footer={<>Вспомнили? <Link href="/login/" className="font-semibold text-accent hover:underline">Войти</Link></>}>
    <form onSubmit={requestLink} className="space-y-4" noValidate>
      <div><label htmlFor="reset-email" className="field-label">Почта</label><input id="reset-email" type="email" autoComplete="email" className="input" placeholder="name@company.com" value={email} onChange={(event) => { setEmail(event.target.value); setError(""); }}/></div>
      {error && <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-xs text-danger">{error}</p>}
      <button type="submit" disabled={busy} className="btn btn-primary w-full">{busy ? "Отправляем…" : "Отправить ссылку"}<Icon name="arrow-right" size={16}/></button>
    </form>
  </AuthCard>;
}
